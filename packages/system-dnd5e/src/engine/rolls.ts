import { idSchema, type Breakdown, type Part } from "@role-manager/game-system";
import { z } from "zod";
import type { CharacterData } from "../character";
import { abilitySchema } from "../schemas";
import type { RulesData } from "./context";
import { deriveSheet } from "./sheet";

/*
 * What a roll from the sheet is made of. The player says what to roll; the dice and the
 * modifiers come from here, on the server.
 */

export const rollCheckSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("ability"), id: abilitySchema }),
  z.strictObject({ kind: z.literal("save"), id: abilitySchema }),
  z.strictObject({ kind: z.literal("skill"), id: idSchema }),
  z.strictObject({ kind: z.literal("initiative") }),
  z.strictObject({ kind: z.literal("attack"), id: idSchema }),
  z.strictObject({
    kind: z.literal("damage"),
    id: idSchema,
    critical: z.boolean().optional(),
    /** Held with two hands, for versatile weapons. */
    twoHanded: z.boolean().optional(),
  }),
  z.strictObject({ kind: z.literal("spellAttack"), id: abilitySchema }),
  z.strictObject({ kind: z.literal("deathSave") }),
]);
export type RollCheck = z.infer<typeof rollCheckSchema>;

export interface CheckRoll {
  /** Dice and flat modifier, for the formula parser: `1d20+5`. */
  formula: string;
  /** Where the flat modifier comes from. */
  parts: Part[];
  /** What is rolled, for the history: the check and the name of the thing, if it has one. */
  label: { kind: RollCheck["kind"]; id?: string; name?: string };
}

const signed = (n: number) => (n === 0 ? "" : n > 0 ? `+${n}` : `${n}`);

function d20(label: CheckRoll["label"], value: Breakdown): CheckRoll {
  return { formula: `1d20${signed(value.total)}`, parts: value.parts, label };
}

/** `undefined` if the character has no such thing. */
export function rollFor(
  data: CharacterData,
  rules: RulesData,
  check: RollCheck,
): CheckRoll | undefined {
  const sheet = deriveSheet(data, rules);
  switch (check.kind) {
    case "ability": {
      const { modifier } = sheet.abilities[check.id];
      return d20(check, {
        total: modifier,
        parts: [{ value: modifier, source: `ability:${check.id}` }],
      });
    }
    case "save":
      return d20(check, sheet.saves[check.id].value);
    case "skill": {
      const skill = sheet.skills.find((s) => s.id === check.id);
      return skill && d20(check, skill.value);
    }
    case "initiative":
      return d20(check, sheet.initiative);
    case "attack": {
      const attack = sheet.attacks.find((a) => a.id === check.id);
      return (
        attack &&
        d20({ kind: "attack", id: attack.id, name: attack.name }, attack.toHit)
      );
    }
    case "damage": {
      const attack = sheet.attacks.find((a) => a.id === check.id);
      if (!attack) return undefined;
      const { bonus } = attack.damage;
      const dice =
        check.twoHanded && attack.versatile
          ? attack.versatile
          : attack.damage.dice;
      const [count = "", faces = ""] = dice?.split("d") ?? [];
      // term/critico: all the damage dice twice, then the modifiers once.
      const rolled = dice
        ? `${Number(count) * (check.critical ? 2 : 1)}d${faces}`
        : "0";
      return {
        formula: `${rolled}${signed(bonus.total)}`,
        parts: bonus.parts,
        label: { kind: "damage", id: attack.id, name: attack.name },
      };
    }
    case "spellAttack": {
      const values = sheet.spellcasting.byAbility[check.id];
      return values && d20(check, values.attack);
    }
    case "deathSave":
      return d20(check, { total: 0, parts: [] });
  }
}
