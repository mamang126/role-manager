import { describe, expect, test } from "bun:test";
import { freeSquares, type Square } from "./placement";

const grid = { size: 70, offsetX: 0, offsetY: 0 };

const overlap = (a: Square, b: Square) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

describe("freeSquares", () => {
  test("puts the first one on the point and the rest beside it, on the grid", () => {
    const found = freeSquares({
      center: { x: 350, y: 210 },
      cells: 1,
      count: 5,
      grid,
      occupied: [],
    });
    expect(found[0]).toEqual({ x: 350, y: 210, width: 70, height: 70 });
    for (const square of found) {
      expect(square.x % 70).toBe(0);
      expect(square.y % 70).toBe(0);
    }
    for (const [i, a] of found.entries()) {
      for (const b of found.slice(i + 1)) expect(overlap(a, b)).toBe(false);
    }
  });

  test("keeps off what is already there, also for big ones", () => {
    const occupied = [{ x: 280, y: 140, width: 140, height: 140 }];
    const found = freeSquares({
      center: { x: 350, y: 210 },
      cells: 2,
      count: 3,
      grid,
      occupied,
    });
    for (const square of found) {
      expect(square.width).toBe(140);
      expect(overlap(square, occupied[0]!)).toBe(false);
    }
  });

  test("follows the offset of the grid", () => {
    const [first] = freeSquares({
      center: { x: 100, y: 100 },
      cells: 1,
      count: 1,
      grid: { size: 70, offsetX: 10, offsetY: 20 },
      occupied: [],
    });
    expect((first!.x - 10) % 70).toBe(0);
    expect((first!.y - 20) % 70).toBe(0);
  });
});
