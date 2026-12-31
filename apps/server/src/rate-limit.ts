export interface RateLimiterOptions {
  /** Attempts allowed per key inside the window. */
  max: number;
  windowMs: number;
  now?: () => number;
}

export interface RateLimiter {
  /** Counts one attempt for `key`. Returns `false` once the limit is exceeded. */
  hit(key: string): boolean;
  /** Forgets the attempts of `key`. */
  reset(key: string): void;
}

/**
 * Fixed-window counter in memory. Enough for a single process (the only supported
 * deployment); it resets on restart, which only ever helps an attacker once.
 */
export function createRateLimiter({
  max,
  windowMs,
  now = Date.now,
}: RateLimiterOptions): RateLimiter {
  const windows = new Map<string, { start: number; count: number }>();
  return {
    reset(key) {
      windows.delete(key);
    },
    hit(key) {
      const t = now();
      // Drop expired windows so the map cannot grow without bound.
      if (windows.size > 10_000) {
        for (const [k, w] of windows) {
          if (t - w.start >= windowMs) windows.delete(k);
        }
      }
      const current = windows.get(key);
      if (!current || t - current.start >= windowMs) {
        windows.set(key, { start: t, count: 1 });
        return max >= 1;
      }
      current.count += 1;
      return current.count <= max;
    },
  };
}
