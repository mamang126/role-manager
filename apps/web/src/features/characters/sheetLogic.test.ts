import { expect, test } from "bun:test";
import type { Sheet } from "@role-manager/system-dnd5e";
import {
  groupSpells,
  healthFill,
  healthTone,
  orderSkills,
  parseAmount,
  previewDamage,
  previewHeal,
  slotCast,
} from "./sheetLogic";

type Spell = Sheet["spellcasting"]["spells"][number];
type Skill = Sheet["skills"][number];

const spell = (id: string, kind: Spell["kind"], level = 1): Spell =>
  ({ id, name: id, level, kind }) as Spell;
const skill = (id: string, proficient: boolean, total: number): Skill =>
  ({ id, proficient, value: { total, parts: [] } }) as unknown as Skill;

test("the bar is danger with half or fewer hit points", () => {
  expect(healthTone(6, 12)).toBe("danger");
  expect(healthTone(7, 12)).toBe("success");
  expect(healthTone(0, 12)).toBe("danger");
  expect(healthFill(5, 10)).toBe(0.5);
  expect(healthFill(3, 0)).toBe(0);
});

test("the preview counts temporary hit points like the engine", () => {
  const hp = { max: 12, damage: 7, tempHp: 0 };
  expect(previewDamage(hp, 3)).toEqual({ kind: "left", current: 2, temp: 0 });
  expect(previewDamage({ ...hp, tempHp: 4 }, 2)).toEqual({
    kind: "leftWithTemp",
    current: 5,
    temp: 2,
  });
  expect(previewDamage(hp, 5).kind).toBe("down");
  expect(previewDamage({ ...hp, damage: 12 }, 1).kind).toBe("atZero");
  expect(previewHeal(hp, 3)).toEqual({ kind: "up", current: 8, temp: 0 });
  expect(previewHeal(hp, 99).current).toBe(12);
  expect(previewHeal({ ...hp, damage: 0 }, 1).kind).toBe("full");
});

test("spells are grouped by what they cost", () => {
  const groups = groupSpells([
    spell("b", "prepared"),
    spell("a", "prepared"),
    spell("light", "cantrip", 0),
    spell("book", "book"),
    spell("free", "at-will"),
  ]);
  expect(groups.cantrips.map((s) => s.id)).toEqual(["light"]);
  expect(groups.prepared.map((s) => s.id)).toEqual(["a", "b"]);
  expect(groups.book.map((s) => s.id)).toEqual(["book"]);
  expect(groups.atWill.map((s) => s.id)).toEqual(["free"]);
});

test("skills with proficiency come first", () => {
  const { good, rest } = orderSkills(
    [
      skill("stealth", false, 2),
      skill("arcana", true, 5),
      skill("athletics", true, 3),
      skill("acrobatics", false, 2),
    ],
    (id) => id,
  );
  expect(good.map((s) => s.id)).toEqual(["arcana", "athletics"]);
  expect(rest.map((s) => s.id)).toEqual(["acrobatics", "stealth"]);
});

test("a spell can be cast while slots are left", () => {
  expect(slotCast(2, 0)).toEqual({ canCast: true, left: 2, after: 1 });
  expect(slotCast(2, 2)).toEqual({ canCast: false, left: 0, after: 0 });
});

test("the amount typed is kept between 0 and 999", () => {
  expect(parseAmount("")).toBe(0);
  expect(parseAmount("7.9")).toBe(7);
  expect(parseAmount("5000")).toBe(999);
  expect(parseAmount("-3")).toBe(0);
  expect(parseAmount("abc")).toBe(0);
});
