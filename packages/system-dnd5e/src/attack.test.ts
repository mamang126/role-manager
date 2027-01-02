import { describe, expect, test } from "bun:test";
import { attackOutcome, criticalFormula } from "./attack";

describe("attack rolls", () => {
  test("hit by reaching the armor class", () => {
    expect(attackOutcome(13, 17, 17)).toBe("hit");
    expect(attackOutcome(12, 16, 17)).toBe("miss");
  });

  test("a natural 20 hits whatever the armor class, a natural 1 never does", () => {
    expect(attackOutcome(20, 21, 30)).toBe("critical");
    expect(attackOutcome(1, 15, 10)).toBe("fumble");
  });

  test("a critical hit doubles the dice, not the modifiers", () => {
    expect(criticalFormula("1d4+2")).toBe("2d4+2");
    expect(criticalFormula("2d6+4+2d4")).toBe("4d6+4+4d4");
    expect(criticalFormula("1")).toBe("1");
  });
});
