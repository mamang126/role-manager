import { describe, expect, test } from "bun:test";
import { remainingTime } from "./time";

describe("remainingTime", () => {
  test("a fresh code of five minutes says 5 min", () => {
    expect(remainingTime(5 * 60_000)).toEqual({ unit: "min", count: 5 });
  });
  test("four minutes and a bit still says 5; just over three says 4", () => {
    expect(remainingTime(4 * 60_000 + 1)).toEqual({ unit: "min", count: 5 });
    expect(remainingTime(3 * 60_000 + 20_000)).toEqual({
      unit: "min",
      count: 4,
    });
  });
  test("a minute or less is counted in seconds", () => {
    expect(remainingTime(60_000)).toEqual({ unit: "sec", count: 60 });
    expect(remainingTime(59_001)).toEqual({ unit: "sec", count: 60 });
    expect(remainingTime(1)).toEqual({ unit: "sec", count: 1 });
  });
  test("nothing left, or a clock gone wrong, is expired", () => {
    expect(remainingTime(0)).toEqual({ unit: "expired", count: 0 });
    expect(remainingTime(-5000)).toEqual({ unit: "expired", count: 0 });
    expect(remainingTime(Number.NaN)).toEqual({ unit: "expired", count: 0 });
  });
});
