import { describe, expect, test } from "bun:test";
import { loadCatalog } from "../content";
import { buildPregenerated } from "../pregenerated";
import { rollFor } from "./rolls";
import { deriveSheet } from "./sheet";

const rules = loadCatalog();
const fighter = buildPregenerated("fighter", rules)!;
const sheet = deriveSheet(fighter, rules);

describe("rolls from the sheet", () => {
  test("a skill takes the modifiers of the sheet", () => {
    const roll = rollFor(fighter, rules, { kind: "skill", id: "perception" })!;
    const value = sheet.skills.find((s) => s.id === "perception")!.value;
    expect(roll.formula).toBe(`1d20+${value.total}`);
    expect(roll.parts).toEqual(value.parts);
  });

  test("damage rolls the weapon dice, twice on a critical", () => {
    const attack = sheet.attacks.find((a) => a.damage.dice)!;
    const [count, faces] = attack.damage.dice!.split("d");
    const normal = rollFor(fighter, rules, { kind: "damage", id: attack.id })!;
    const critical = rollFor(fighter, rules, {
      kind: "damage",
      id: attack.id,
      critical: true,
    })!;
    expect(normal.formula.startsWith(`${count}d${faces}`)).toBe(true);
    expect(critical.formula.startsWith(`${Number(count) * 2}d${faces}`)).toBe(
      true,
    );
    expect(critical.parts).toEqual(normal.parts);
  });

  test("an unarmed strike has no die", () => {
    const roll = rollFor(fighter, rules, { kind: "damage", id: "unarmed" })!;
    const bonus = sheet.attacks.find((a) => a.id === "unarmed")!.damage.bonus;
    expect(roll.formula).toBe(`0+${bonus.total}`);
  });

  test("what the character does not have cannot be rolled", () => {
    expect(
      rollFor(fighter, rules, { kind: "attack", id: "longbow-of-nobody" }),
    ).toBeUndefined();
    expect(
      rollFor(fighter, rules, { kind: "spellAttack", id: "int" }),
    ).toBeUndefined();
  });
});
