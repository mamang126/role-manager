/*
 * Hit points after damage or healing. Pure and shared: the server applies these (engine/play.ts)
 * and the browser uses them to say how the health will be left before anything is sent.
 * Rules: term/puntos-de-golpe-temporales and term/curacion.
 */

export interface HitPoints {
  max: number;
  /** Points lost (stored as damage, not as what is left). */
  damage: number;
  tempHp: number;
}

export interface HitPointsAfter extends HitPoints {
  current: number;
  /** Damage that got past the temporary hit points. */
  through: number;
}

export const currentHitPoints = (hp: Pick<HitPoints, "max" | "damage">) =>
  Math.max(0, hp.max - hp.damage);

/** Temporary hit points absorb damage first; the rest lowers the hit points. */
export function afterDamage(hp: HitPoints, amount: number): HitPointsAfter {
  const absorbed = Math.min(hp.tempHp, amount);
  const through = amount - absorbed;
  const damage =
    through === 0 ? hp.damage : Math.min(hp.max, hp.damage + through);
  const next = { max: hp.max, damage, tempHp: hp.tempHp - absorbed };
  return { ...next, current: currentHitPoints(next), through };
}

/** Healing never goes over the maximum and leaves the temporary hit points alone. */
export function afterHeal(hp: HitPoints, amount: number): HitPointsAfter {
  const next = {
    max: hp.max,
    damage: Math.max(0, hp.damage - amount),
    tempHp: hp.tempHp,
  };
  return { ...next, current: currentHitPoints(next), through: 0 };
}
