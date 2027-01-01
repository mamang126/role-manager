import { idSchema } from "@role-manager/game-system";
import { z } from "zod";
import {
  MAX_INVENTORY,
  stateSchema,
  type CharacterData,
  type CharacterState,
} from "../character";
import { afterDamage, afterHeal } from "../health";
import { coinSchema } from "../schemas";
import { entry, type RulesData } from "./context";
import { deriveSheet } from "./sheet";

/*
 * What changes during a game. Pure: it takes the stored character and an action and returns
 * the new one. Rules: term/descanso-corto, term/descanso-largo, rule/puntos-de-golpe-temporales
 * and rule/llegar-a-0-puntos-de-golpe.
 */

const amount = z.number().int().min(1).max(999);
const step = z.union([z.literal(1), z.literal(-1)]);
const itemKey = z.string().min(1).max(40);
const quantity = z.number().int().min(0).max(9999);

export const playActionSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("damage"),
    amount,
    critical: z.boolean().optional(),
  }),
  z.strictObject({ type: z.literal("heal"), amount }),
  z.strictObject({
    type: z.literal("tempHp"),
    amount: z.number().int().min(0).max(999),
  }),
  z.strictObject({ type: z.literal("slot"), delta: step }),
  z.strictObject({
    type: z.literal("resource"),
    id: z.string().max(60),
    delta: step,
  }),
  z.strictObject({
    type: z.literal("condition"),
    id: idSchema,
    on: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("exhaustion"),
    level: z.number().int().min(0).max(6),
  }),
  z.strictObject({ type: z.literal("inspiration"), value: z.boolean() }),
  z.strictObject({
    type: z.literal("deathSave"),
    result: z.enum(["success", "failure"]),
    delta: step,
  }),
  z.strictObject({
    type: z.literal("rest"),
    kind: z.enum(["short", "long"]),
    /** Short rest: spend the hit point die. The server rolls it. */
    spendHitDie: z.boolean().optional(),
  }),
  z.strictObject({
    type: z.literal("addItem"),
    id: idSchema.optional(),
    name: z.string().trim().min(1).max(80).optional(),
    quantity: quantity.min(1),
  }),
  z.strictObject({
    type: z.literal("item"),
    key: itemKey,
    quantity: quantity.optional(),
    equipped: z.boolean().optional(),
  }),
  z.strictObject({ type: z.literal("removeItem"), key: itemKey }),
  z.strictObject({
    type: z.literal("coins"),
    coin: coinSchema,
    amount: z.number().int().min(0).max(1_000_000),
  }),
]);
export type PlayAction = z.infer<typeof playActionSchema>;

export type PlayError =
  /** Resting needs at least 1 hit point. */
  "no_hit_points" | "no_hit_dice" | "not_found" | "inventory_full";

export type PlayResult =
  | { ok: true; data: CharacterData; hitDieRoll?: number }
  | { ok: false; error: PlayError };

const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value));
const NO_SAVES = { successes: 0, failures: 0 };

/** `rollDie` is the server's dice: only a short rest uses it. */
export function applyPlay(
  input: CharacterData,
  rules: RulesData,
  action: PlayAction,
  rollDie: (faces: number) => number,
): PlayResult {
  const sheet = deriveSheet(input, rules);
  const max = sheet.hitPoints.total;
  const data: CharacterData = structuredClone(input);
  const state: CharacterState = data.state ?? stateSchema.parse({});
  data.state = state;
  const done = (extra?: { hitDieRoll: number }): PlayResult => ({
    ok: true,
    data,
    ...extra,
  });
  const fail = (error: PlayError): PlayResult => ({ ok: false, error });
  const current = () => Math.max(0, max - state.damage);

  const heal = (points: number) => {
    const wasDown = current() === 0;
    state.damage = afterHeal({ max, ...state }, points).damage;
    if (wasDown && current() > 0) state.deathSaves = { ...NO_SAVES };
  };

  switch (action.type) {
    case "damage": {
      const before = current();
      const hit = afterDamage({ max, ...state }, action.amount);
      const rest = hit.through;
      state.tempHp = hit.tempHp;
      if (rest === 0) return done();
      state.damage = hit.damage;
      if (before === 0) {
        // Damage at 0 is a failed death save, two if critical; massive damage kills.
        const failures =
          rest >= max
            ? 3
            : state.deathSaves.failures + (action.critical ? 2 : 1);
        state.deathSaves = {
          successes: 0,
          failures: Math.min(3, failures),
        };
      } else if (rest >= before) {
        // Falling to 0 starts the count; what is left over may kill outright.
        state.deathSaves = {
          successes: 0,
          failures: rest - before >= max ? 3 : 0,
        };
      }
      return done();
    }
    case "heal":
      heal(action.amount);
      return done();
    case "tempHp":
      // They do not add up: the player says which amount to keep.
      state.tempHp = action.amount;
      return done();
    case "slot":
      state.slotsUsed = clamp(
        state.slotsUsed + action.delta,
        sheet.spellcasting.slots,
      );
      return done();
    case "resource": {
      const resource = sheet.resources.find((r) => r.id === action.id);
      if (!resource) return fail("not_found");
      state.used[action.id] = clamp(
        (state.used[action.id] ?? 0) + action.delta,
        resource.max,
      );
      return done();
    }
    case "condition": {
      // Exhaustion has levels and its own action.
      if (!rules.get("condition", action.id) || action.id === "exhaustion") {
        return fail("not_found");
      }
      const others = state.conditions.filter((id) => id !== action.id);
      state.conditions = action.on ? [...others, action.id] : others;
      return done();
    }
    case "exhaustion":
      state.exhaustion = action.level;
      return done();
    case "inspiration":
      state.inspiration = action.value;
      return done();
    case "deathSave": {
      const key = action.result === "success" ? "successes" : "failures";
      state.deathSaves[key] = clamp(state.deathSaves[key] + action.delta, 3);
      return done();
    }
    case "rest": {
      if (current() === 0) return fail("no_hit_points");
      if (action.kind === "long") {
        state.damage = 0;
        state.tempHp = 0;
        state.slotsUsed = 0;
        state.used = {};
        state.hitDiceUsed = 0;
        state.exhaustion = Math.max(0, state.exhaustion - 1);
        state.deathSaves = { ...NO_SAVES };
        // species/human «Ingenioso».
        if (data.choices.speciesId === "human") state.inspiration = true;
        return done();
      }
      for (const resource of sheet.resources) {
        const used = state.used[resource.id] ?? 0;
        if (resource.recharge === "short") state.used[resource.id] = 0;
        else if (resource.shortRegain) {
          state.used[resource.id] = Math.max(0, used - resource.shortRegain);
        }
      }
      if (sheet.spellcasting.slotRecharge === "short") state.slotsUsed = 0;
      if (!action.spendHitDie) return done();
      // A level 1 character has one hit point die.
      if (state.hitDiceUsed >= 1) return fail("no_hit_dice");
      state.hitDiceUsed += 1;
      const roll = rollDie(sheet.hitDie);
      heal(Math.max(1, roll + sheet.abilities.con.modifier));
      return done({ hitDieRoll: roll });
    }
    case "addItem": {
      if (action.id && entry(rules, "equipment", action.id) === undefined) {
        return fail("not_found");
      }
      if (!action.id && !action.name) return fail("not_found");
      if (state.inventory.length >= MAX_INVENTORY)
        return fail("inventory_full");
      const numbers = state.inventory.map((i) => Number(i.key.split("-")[1]));
      state.inventory.push({
        key: `item-${Math.max(0, ...numbers.filter(Number.isFinite)) + 1}`,
        ...(action.id ? { id: action.id } : {}),
        ...(action.name ? { name: action.name } : {}),
        quantity: action.quantity,
        equipped: false,
      });
      return done();
    }
    case "item": {
      const item = state.inventory.find((i) => i.key === action.key);
      if (!item) return fail("not_found");
      if (action.quantity !== undefined) item.quantity = action.quantity;
      if (action.equipped !== undefined) {
        item.equipped = action.equipped;
        const worn = entry(rules, "equipment", item.id);
        // Only one suit of armour and one shield at a time.
        if (action.equipped && worn?.kind === "armor") {
          const shield = worn.category === "shield";
          for (const other of state.inventory) {
            const armor = entry(rules, "equipment", other.id);
            if (other !== item && armor?.kind === "armor") {
              if ((armor.category === "shield") === shield) {
                other.equipped = false;
              }
            }
          }
        }
      }
      return done();
    }
    case "removeItem": {
      const left = state.inventory.filter((i) => i.key !== action.key);
      if (left.length === state.inventory.length) return fail("not_found");
      state.inventory = left;
      return done();
    }
    case "coins":
      state.coins[action.coin] = action.amount;
      return done();
  }
}
