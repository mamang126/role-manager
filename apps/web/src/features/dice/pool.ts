/*
 * The dice chosen by tapping, and the formula they make. The server reads and checks the
 * formula (same limits as `LIMITS` in `core`): this only builds it.
 */

export const POOL_FACES = [4, 6, 8, 10, 12, 20, 100] as const;
export type PoolFaces = (typeof POOL_FACES)[number];

/** All dice together, and the largest bonus either way. */
export const POOL_MAX_DICE = 40;
export const POOL_MAX_BONUS = 99;

export interface Pool {
  dice: Partial<Record<PoolFaces, number>>;
  bonus: number;
}

export const EMPTY_POOL: Pool = { dice: {}, bonus: 0 };

export const diceCount = (pool: Pool) =>
  POOL_FACES.reduce((sum, faces) => sum + (pool.dice[faces] ?? 0), 0);

export function addDie(pool: Pool, faces: PoolFaces, delta: 1 | -1): Pool {
  if (delta > 0 && diceCount(pool) >= POOL_MAX_DICE) return pool;
  const count = Math.max(0, (pool.dice[faces] ?? 0) + delta);
  return { ...pool, dice: { ...pool.dice, [faces]: count } };
}

export function addBonus(pool: Pool, delta: number): Pool {
  const bonus = Math.max(
    -POOL_MAX_BONUS,
    Math.min(POOL_MAX_BONUS, pool.bonus + delta),
  );
  return { ...pool, bonus };
}

/** `2d6+1d20-1`, or nothing while no die is chosen. */
export function poolFormula({ dice, bonus }: Pool): string {
  const terms = POOL_FACES.filter((faces) => dice[faces]).map(
    (faces) => `${dice[faces]}d${faces}`,
  );
  if (terms.length === 0) return "";
  const text = terms.join("+");
  if (bonus === 0) return text;
  return `${text}${bonus > 0 ? "+" : ""}${bonus}`;
}
