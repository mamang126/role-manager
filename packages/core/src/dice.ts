/*
 * Dice formulas and rolls. Rolls happen only on the server (the browser just shows the
 * result), with a cryptographic generator without modulo bias. There is no evaluation of
 * code: a formula is a sum of dice and numbers.
 */

export const DIE_FACES = [4, 6, 8, 10, 12, 20, 100] as const;
export type Faces = (typeof DIE_FACES)[number];

export const LIMITS = {
  /** Characters of a formula. */
  length: 60,
  /** Dice in a formula, all terms together. */
  dice: 40,
  terms: 10,
  /** Largest number that can be added or subtracted. */
  constant: 1000,
} as const;

export type Term =
  | { kind: "dice"; sign: 1 | -1; count: number; faces: Faces }
  | { kind: "constant"; sign: 1 | -1; value: number };

export type FormulaError =
  | "empty"
  | "too_long"
  | "syntax"
  | "faces"
  | "too_many_dice"
  | "too_many_terms"
  | "constant";

export type ParseResult =
  { ok: true; terms: Term[] } | { ok: false; error: FormulaError };

export function parseFormula(input: string): ParseResult {
  if (input.length > LIMITS.length) return { ok: false, error: "too_long" };
  const text = input.replace(/\s+/g, "").toLowerCase();
  if (text === "") return { ok: false, error: "empty" };
  // A sum: an optional sign, a term, then signed terms.
  if (!/^-?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/.test(text)) {
    return { ok: false, error: "syntax" };
  }
  const terms: Term[] = [];
  let dice = 0;
  for (const [, sign = "", body = ""] of text.matchAll(
    /([+-]?)(\d*d\d+|\d+)/g,
  )) {
    const s = sign === "-" ? -1 : 1;
    if (body.includes("d")) {
      const [n = "", f = ""] = body.split("d");
      const count = n === "" ? 1 : Number(n);
      const faces = Number(f) as Faces;
      if (!DIE_FACES.includes(faces)) return { ok: false, error: "faces" };
      if (count < 1) return { ok: false, error: "syntax" };
      dice += count;
      if (dice > LIMITS.dice) return { ok: false, error: "too_many_dice" };
      terms.push({ kind: "dice", sign: s, count, faces });
    } else {
      const value = Number(body);
      if (value > LIMITS.constant) return { ok: false, error: "constant" };
      terms.push({ kind: "constant", sign: s, value });
    }
    if (terms.length > LIMITS.terms) {
      return { ok: false, error: "too_many_terms" };
    }
  }
  return { ok: true, terms };
}

/** A whole number from 1 to `faces`, all equally likely. */
export type DieRoller = (faces: number) => number;

/**
 * Builds a roller on a source of 32-bit numbers. Values above the last whole multiple of
 * `faces` are thrown away and drawn again, so no face is favored by the remainder.
 */
export function dieRoller(uint32: () => number): DieRoller {
  return (faces) => {
    const limit = 2 ** 32 - (2 ** 32 % faces);
    let n = uint32();
    while (n >= limit) n = uint32();
    return (n % faces) + 1;
  };
}

export const secureRoller: DieRoller = dieRoller(
  () => crypto.getRandomValues(new Uint32Array(1))[0] ?? 0,
);

export type RollMode = "normal" | "advantage" | "disadvantage";

export interface Die {
  faces: Faces;
  value: number;
  /** `false` for the die discarded by advantage, disadvantage or «drop the lowest». */
  kept: boolean;
}

export type RolledTerm =
  | { kind: "dice"; sign: 1 | -1; faces: Faces; dice: Die[] }
  | { kind: "constant"; sign: 1 | -1; value: number };

export interface RollResult {
  mode: RollMode;
  terms: RolledTerm[];
  total: number;
  /** Value of the single d20 kept, to celebrate a natural 20 or 1. */
  natural?: number;
}

/**
 * Rolls parsed terms. With advantage or disadvantage, the first term that is exactly one d20
 * is rolled twice and the worse (or better) die is kept in the result, marked as discarded.
 */
export function rollTerms(
  terms: readonly Term[],
  mode: RollMode = "normal",
  roll: DieRoller = secureRoller,
): RollResult {
  const single = terms.findIndex(
    (t) => t.kind === "dice" && t.count === 1 && t.faces === 20,
  );
  const applied: RollMode = single < 0 ? "normal" : mode;
  let natural: number | undefined;
  const rolled: RolledTerm[] = terms.map((term, i) => {
    if (term.kind === "constant") return { ...term };
    const twice = i === single && applied !== "normal";
    const dice: Die[] = Array.from({ length: twice ? 2 : term.count }, () => ({
      faces: term.faces,
      value: roll(term.faces),
      kept: true,
    }));
    if (twice) {
      const [a, b] = dice as [Die, Die];
      const firstWins =
        applied === "advantage" ? a.value >= b.value : a.value <= b.value;
      (firstWins ? b : a).kept = false;
    }
    if (i === single) natural = dice.find((d) => d.kept)?.value;
    return { kind: "dice", sign: term.sign, faces: term.faces, dice };
  });
  const total = rolled.reduce(
    (sum, t) =>
      sum +
      t.sign *
        (t.kind === "constant"
          ? t.value
          : t.dice.reduce((n, d) => n + (d.kept ? d.value : 0), 0)),
    0,
  );
  return {
    mode: applied,
    terms: rolled,
    total,
    ...(natural === undefined ? {} : { natural }),
  };
}

/** Four d6, without the lowest: one of the six results of random ability scores. */
export function rollAbilityScore(roll: DieRoller = secureRoller): {
  dice: Die[];
  total: number;
} {
  const dice: Die[] = Array.from({ length: 4 }, () => ({
    faces: 6,
    value: roll(6),
    kept: true,
  }));
  const lowest = dice.reduce((low, d) => (d.value < low.value ? d : low));
  lowest.kept = false;
  return { dice, total: dice.reduce((n, d) => n + (d.kept ? d.value : 0), 0) };
}
