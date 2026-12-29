import { describe, expect, test } from "bun:test";
import { createRateLimiter } from "./rate-limit";

describe("rate limiter", () => {
  test("allows up to max and then refuses, per key", () => {
    const limiter = createRateLimiter({ max: 3, windowMs: 1000 });
    expect([1, 2, 3, 4].map(() => limiter.hit("a"))).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(limiter.hit("b")).toBe(true);
  });

  test("starts a new window after it expires", () => {
    let t = 0;
    const limiter = createRateLimiter({ max: 1, windowMs: 1000, now: () => t });
    expect(limiter.hit("a")).toBe(true);
    expect(limiter.hit("a")).toBe(false);
    t = 1000;
    expect(limiter.hit("a")).toBe(true);
  });
});
