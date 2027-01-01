import { expect, test } from "bun:test";
import { afterDamage, afterHeal, currentHitPoints } from "./health";

const hp = { max: 12, damage: 7, tempHp: 0 };

test("damage lowers the hit points", () => {
  const r = afterDamage(hp, 3);
  expect(r.current).toBe(2);
  expect(r.through).toBe(3);
});

test("temporary hit points absorb damage first", () => {
  const r = afterDamage({ ...hp, tempHp: 4 }, 6);
  expect(r.tempHp).toBe(0);
  expect(r.through).toBe(2);
  expect(r.current).toBe(3);
  const only = afterDamage({ ...hp, tempHp: 4 }, 3);
  expect(only.tempHp).toBe(1);
  expect(only.current).toBe(5);
});

test("damage stops at 0 and healing at the maximum", () => {
  expect(afterDamage(hp, 999).current).toBe(0);
  expect(afterHeal(hp, 999).current).toBe(12);
  expect(afterHeal({ ...hp, tempHp: 3 }, 1).tempHp).toBe(3);
  expect(currentHitPoints({ max: 5, damage: 9 })).toBe(0);
});
