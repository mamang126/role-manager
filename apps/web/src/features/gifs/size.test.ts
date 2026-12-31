import { describe, expect, test } from "bun:test";
import { GIF_MIN_SIDE, placeGif, resizeBox } from "./size";

describe("GIF boxes", () => {
  test("a new one is centred, a third of the view, with its proportions", () => {
    expect(
      placeGif(
        { x: 0, y: 0, width: 900, height: 600 },
        { width: 200, height: 100 },
      ),
    ).toEqual({ x: 300, y: 225, width: 300, height: 150 });
  });

  test("grows and shrinks around its centre, not below the minimum", () => {
    const box = { x: 100, y: 100, width: 100, height: 50 };
    expect(resizeBox(box, 2)).toEqual({
      x: 50,
      y: 75,
      width: 200,
      height: 100,
    });
    expect(resizeBox(box, 0.01).height).toBe(GIF_MIN_SIDE);
  });
});
