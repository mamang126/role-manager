import { describe, expect, test } from "bun:test";
import { characterModel, emptyCharacter, SCHEMA_VERSION } from "./character";

describe("character model", () => {
  test("an empty draft is valid and keeps nothing derived", () => {
    const draft = emptyCharacter();
    expect(characterModel.read(draft, SCHEMA_VERSION)).toEqual(draft);
    expect(Object.keys(draft)).not.toContain("hpMax");
  });

  test("a character saved with version 1 is migrated on reading", () => {
    const old = {
      name: "Brida",
      hp: { lost: 3 },
      choices: { classId: "fighter" },
    };
    const read = characterModel.read(old, 1);
    expect(read.state?.damage).toBe(3);
    expect(read.choices.classId).toBe("fighter");
    expect("hp" in read).toBe(false);
  });

  test("refuses unknown versions and unknown fields", () => {
    expect(() => characterModel.read({}, 3)).toThrow();
    expect(() => characterModel.read({ armorClass: 30 }, 2)).toThrow();
  });
});
