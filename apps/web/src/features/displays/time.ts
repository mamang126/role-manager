/**
 * How long a code has left, as the page says it: `min` while there is more than a minute
 * (rounded up, so «caduca en 1 min» never hides a minute that is already gone), then `sec`.
 */
export type Remaining =
  { unit: "min" | "sec"; count: number } | { unit: "expired"; count: 0 };

export function remainingTime(msLeft: number): Remaining {
  if (!(msLeft > 0)) return { unit: "expired", count: 0 };
  if (msLeft > 60_000)
    return { unit: "min", count: Math.ceil(msLeft / 60_000) };
  return { unit: "sec", count: Math.ceil(msLeft / 1000) };
}
