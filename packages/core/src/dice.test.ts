import { describe, expect, test } from "bun:test";
import {
  DIE_FACES,
  dieRoller,
  LIMITS,
  parseFormula,
  rollAbilityScore,
  rollTerms,
  secureRoller,
  type DieRoller,
  type Term,
} from "./dice";

const terms = (formula: string): Term[] => {
  const parsed = parseFormula(formula);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.terms;
};

/** Returns the given values in order. */
const fixed = (...values: number[]): DieRoller => {
  let i = 0;
  return () => values[i++] ?? 1;
};

describe("parseFormula", () => {
  test("reads sums of dice and numbers", () => {
    expect(terms(" d20 + 2d6 - 3 ")).toEqual([
      { kind: "dice", sign: 1, count: 1, faces: 20 },
      { kind: "dice", sign: 1, count: 2, faces: 6 },
      { kind: "constant", sign: -1, value: 3 },
    ]);
  });

  test.each([
    ["", "empty"],
    ["hola", "syntax"],
    ["1d20+", "syntax"],
    ["2d6*3", "syntax"],
    ["1d20;process.exit()", "syntax"],
    ["(1d6)", "syntax"],
    ["0d6", "syntax"],
    ["1d7", "faces"],
    ["1d0", "faces"],
    ["1d1000000", "faces"],
    ["41d6", "too_many_dice"],
    ["30d6+11d8", "too_many_dice"],
    ["999999999d6", "too_many_dice"],
    ["1+1+1+1+1+1+1+1+1+1+1", "too_many_terms"],
    ["1001", "constant"],
    ["1".repeat(LIMITS.length + 1), "too_long"],
  ])("rejects %p as %p", (formula, error) => {
    expect(parseFormula(formula)).toEqual({ ok: false, error: error as never });
  });
});

describe("rollTerms", () => {
  test("adds dice and constants", () => {
    const result = rollTerms(terms("2d6+3-1d4"), "normal", fixed(4, 5, 2));
    expect(result.total).toBe(10);
  });

  test("advantage keeps the higher d20 and shows the other", () => {
    const result = rollTerms(terms("1d20+5"), "advantage", fixed(7, 18));
    expect(result.total).toBe(23);
    expect(result.natural).toBe(18);
    expect(result.terms[0]).toMatchObject({
      dice: [
        { value: 7, kept: false },
        { value: 18, kept: true },
      ],
    });
  });

  test("disadvantage keeps the lower one", () => {
    const result = rollTerms(terms("1d20"), "disadvantage", fixed(7, 18));
    expect(result).toMatchObject({ total: 7, natural: 7 });
  });

  test("advantage does not apply without a single d20", () => {
    const result = rollTerms(terms("2d20"), "advantage", fixed(3, 4));
    expect(result).toMatchObject({ mode: "normal", total: 7 });
    expect(result.natural).toBeUndefined();
  });

  test("ability scores drop only one of the lowest dice", () => {
    expect(rollAbilityScore(fixed(2, 6, 2, 5)).total).toBe(13);
  });
});

describe("generator", () => {
  test("draws again instead of favoring the low faces", () => {
    // 2^32 is not a multiple of 6: the last four values would repeat faces 1 to 4.
    const source = [2 ** 32 - 1, 2 ** 32 - 4, 5];
    let i = 0;
    const roll = dieRoller(() => source[i++]!);
    expect(roll(6)).toBe(6);
    expect(i).toBe(3);
  });

  test.each([...DIE_FACES])("d%i is uniform", (faces) => {
    const perFace = 2000;
    const counts: number[] = Array.from({ length: faces }, () => 0);
    for (let i = 0; i < faces * perFace; i++) {
      const value = secureRoller(faces);
      expect(Number.isInteger(value)).toBe(true);
      counts[value - 1] = (counts[value - 1] ?? Number.NaN) + 1;
    }
    const chi = counts.reduce((s, n) => s + (n - perFace) ** 2 / perFace, 0);
    // Critical value for one false alarm in a million runs (Wilson-Hilferty, z = 4.75).
    const df = faces - 1;
    const limit = df * (1 - 2 / (9 * df) + 4.75 * Math.sqrt(2 / (9 * df))) ** 3;
    expect(chi).toBeLessThan(limit);
    expect(counts).toHaveLength(faces);
  });
});
