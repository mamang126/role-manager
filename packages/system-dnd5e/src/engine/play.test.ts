import { describe, expect, test } from "bun:test";
import type { CharacterData } from "../character";
import { loadCatalog } from "../content";
import { buildPregenerated } from "../pregenerated";
import { applyPlay, playActionSchema, type PlayAction } from "./play";
import { deriveSheet } from "./sheet";

const rules = loadCatalog();
const roll = () => 5;
const of = (classId: string) => buildPregenerated(classId, rules)!;
const max = (data: CharacterData) => deriveSheet(data, rules).hitPoints.total;

function play(data: CharacterData, ...actions: PlayAction[]): CharacterData {
  return actions.reduce((current, action) => {
    const result = applyPlay(current, rules, action, roll);
    if (!result.ok) throw new Error(result.error);
    return result.data;
  }, data);
}
const damage = (amount: number, critical?: boolean): PlayAction => ({
  type: "damage",
  amount,
  ...(critical ? { critical } : {}),
});
const fighter = of("fighter");

describe("hit points", () => {
  test("dropping to 0 stops at 0 and starts the death saves", () => {
    const down = play(fighter, damage(max(fighter) + 2));
    expect(down.state!.damage).toBe(max(fighter));
    expect(down.state!.deathSaves).toEqual({ successes: 0, failures: 0 });
    expect(fighter.state!.damage).toBe(0);
  });

  test("left over damage equal to the maximum kills outright", () => {
    const dead = play(fighter, damage(max(fighter) * 2));
    expect(dead.state!.deathSaves.failures).toBe(3);
  });

  test("damage at 0 is a failed death save, two if critical", () => {
    const down = play(fighter, damage(max(fighter)));
    expect(play(down, damage(1)).state!.deathSaves.failures).toBe(1);
    expect(play(down, damage(1, true)).state!.deathSaves.failures).toBe(2);
    expect(play(down, damage(max(fighter))).state!.deathSaves.failures).toBe(3);
  });

  test("healing never goes above the maximum and clears the death saves", () => {
    const down = play(fighter, damage(max(fighter)), damage(1));
    const healed = play(down, { type: "heal", amount: 999 });
    expect(healed.state!.damage).toBe(0);
    expect(healed.state!.deathSaves).toEqual({ successes: 0, failures: 0 });
  });

  test("temporary hit points are lost first and do not add up", () => {
    const shielded = play(
      fighter,
      { type: "tempHp", amount: 3 },
      { type: "tempHp", amount: 5 },
    );
    expect(shielded.state!.tempHp).toBe(5);
    const hit = play(shielded, damage(7));
    expect(hit.state).toMatchObject({ tempHp: 0, damage: 2 });
    expect(play(shielded, damage(2)).state).toMatchObject({
      tempHp: 3,
      damage: 0,
    });
  });
});

describe("rests", () => {
  const worn = play(
    fighter,
    damage(6),
    { type: "resource", id: "second-wind", delta: 1 },
    { type: "resource", id: "second-wind", delta: 1 },
    { type: "exhaustion", level: 2 },
    { type: "tempHp", amount: 4 },
  );

  test("a short rest gives back one use and may spend the hit die", () => {
    const rested = applyPlay(
      worn,
      rules,
      { type: "rest", kind: "short", spendHitDie: true },
      roll,
    );
    if (!rested.ok) throw new Error(rested.error);
    const con = deriveSheet(worn, rules).abilities.con.modifier;
    expect(rested.hitDieRoll).toBe(5);
    expect(rested.data.state!.damage).toBe(
      Math.max(0, worn.state!.damage - 5 - con),
    );
    expect(rested.data.state!.used["second-wind"]).toBe(1);
    expect(rested.data.state!.exhaustion).toBe(2);
    const again = applyPlay(
      rested.data,
      rules,
      { type: "rest", kind: "short", spendHitDie: true },
      roll,
    );
    expect(again).toEqual({ ok: false, error: "no_hit_dice" });
  });

  test("a long rest restores everything and lowers exhaustion by 1", () => {
    const rested = play(worn, { type: "rest", kind: "long" });
    expect(rested.state).toMatchObject({
      damage: 0,
      tempHp: 0,
      used: {},
      hitDiceUsed: 0,
      exhaustion: 1,
      // The ready-made fighter is human.
      inspiration: true,
    });
  });

  test("nobody rests at 0 hit points", () => {
    const down = play(fighter, damage(999));
    for (const kind of ["short", "long"] as const) {
      expect(applyPlay(down, rules, { type: "rest", kind }, roll)).toEqual({
        ok: false,
        error: "no_hit_points",
      });
    }
  });

  test("pact slots come back with a short rest, the others do not", () => {
    for (const [classId, left] of [
      ["warlock", 0],
      ["wizard", 1],
    ] as const) {
      const rested = play(
        of(classId),
        { type: "slot", delta: 1 },
        { type: "rest", kind: "short" },
      );
      expect(rested.state!.slotsUsed).toBe(left);
    }
  });
});

describe("the rest of the state", () => {
  test("uses never go below none or above the total", () => {
    const wizard = play(
      of("wizard"),
      { type: "slot", delta: -1 },
      { type: "slot", delta: 1 },
      { type: "slot", delta: 1 },
      { type: "slot", delta: 1 },
    );
    expect(wizard.state!.slotsUsed).toBe(2);
  });

  test("conditions are those of the manual", () => {
    const prone = play(fighter, { type: "condition", id: "prone", on: true });
    expect(prone.state!.conditions).toEqual(["prone"]);
    for (const id of ["inventada", "exhaustion"]) {
      const result = applyPlay(
        fighter,
        rules,
        { type: "condition", id, on: true },
        roll,
      );
      expect(result.ok).toBe(false);
    }
  });

  test("inventory lines are added, worn and removed", () => {
    const added = play(fighter, {
      type: "addItem",
      id: "leather-armor",
      quantity: 1,
    });
    const item = added.state!.inventory.at(-1)!;
    const worn = play(added, { type: "item", key: item.key, equipped: true });
    const armours = worn.state!.inventory.filter((i) => {
      const found = rules.get("equipment", i.id ?? "");
      return (
        i.equipped &&
        found?.type === "equipment" &&
        found.kind === "armor" &&
        found.category !== "shield"
      );
    });
    expect(armours).toHaveLength(1);
    const gone = play(worn, { type: "removeItem", key: item.key });
    expect(gone.state!.inventory).toHaveLength(fighter.state!.inventory.length);
  });

  test("actions from outside are validated", () => {
    expect(playActionSchema.safeParse(damage(-1)).success).toBe(false);
    expect(
      playActionSchema.safeParse({ type: "heal", amount: 1.5 }).success,
    ).toBe(false);
  });
});
