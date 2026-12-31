import { describe, expect, test } from "bun:test";
import {
  EMPTY_POOL,
  POOL_MAX_BONUS,
  POOL_MAX_DICE,
  addBonus,
  addDie,
  diceCount,
  poolFormula,
} from "./pool";

describe("dice pool", () => {
  test("builds a formula in the order of the dice", () => {
    let pool = addDie(EMPTY_POOL, 20, 1);
    pool = addDie(addDie(pool, 6, 1), 6, 1);
    expect(poolFormula(pool)).toBe("2d6+1d20");
    expect(poolFormula(addBonus(pool, 3))).toBe("2d6+1d20+3");
    expect(poolFormula(addBonus(pool, -2))).toBe("2d6+1d20-2");
  });

  test("is empty without dice, whatever the bonus", () => {
    expect(poolFormula(addBonus(EMPTY_POOL, 5))).toBe("");
    expect(poolFormula(addDie(addDie(EMPTY_POOL, 8, 1), 8, -1))).toBe("");
  });

  test("keeps inside its limits", () => {
    let pool = EMPTY_POOL;
    for (let i = 0; i < POOL_MAX_DICE + 5; i++) pool = addDie(pool, 4, 1);
    expect(diceCount(pool)).toBe(POOL_MAX_DICE);
    expect(addDie(EMPTY_POOL, 4, -1).dice[4]).toBe(0);
    expect(addBonus(EMPTY_POOL, 500).bonus).toBe(POOL_MAX_BONUS);
    expect(addBonus(EMPTY_POOL, -500).bonus).toBe(-POOL_MAX_BONUS);
  });
});
