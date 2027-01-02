/*
 * What an attack roll achieves (rules «Tiradas de ataque», p. 7, and «Críticos», p. 18, of
 * the SRD).
 */

export type AttackOutcome = "critical" | "hit" | "miss" | "fumble";

/**
 * A 20 on the die always hits and is a critical hit; a 1 always misses. Otherwise the roll
 * hits if it reaches the armor class.
 */
export function attackOutcome(
  natural: number | undefined,
  total: number,
  armorClass: number,
): AttackOutcome {
  if (natural === 20) return "critical";
  if (natural === 1) return "fumble";
  return total >= armorClass ? "hit" : "miss";
}

/** The damage of a critical hit: every damage die twice, the modifiers once. */
export const criticalFormula = (formula: string): string =>
  formula.replace(/(\d+)d/g, (_, count: string) => `${Number(count) * 2}d`);
