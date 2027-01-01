import { describe, expect, test } from "bun:test";
import {
  GRID_MAX,
  GRID_MIN,
  MAX_SCALE,
  clampGridSize,
  contentBounds,
  fitView,
  gridChanges,
  gridLines,
  normalizeGrid,
  nudgeGrid,
  parseGridNumber,
  pinchView,
  visibleBounds,
  wrapOffset,
  zoomAround,
} from "./view";

describe("view", () => {
  test("zooming keeps the point under the pointer where it is", () => {
    const view = { x: 10, y: 20, scale: 1 };
    const next = zoomAround(view, { x: 110, y: 120 }, 2);
    // Map point under the pointer before: (100, 100). After: same screen point.
    expect(next.x + 100 * next.scale).toBeCloseTo(110);
    expect(next.y + 100 * next.scale).toBeCloseTo(120);
  });

  test("the scale is limited", () => {
    expect(
      zoomAround({ x: 0, y: 0, scale: 1 }, { x: 0, y: 0 }, 1000).scale,
    ).toBe(MAX_SCALE);
  });

  test("two fingers apart zoom in and moving together pans", () => {
    const view = { x: 0, y: 0, scale: 1 };
    const zoomed = pinchView(
      view,
      [
        { x: 90, y: 100 },
        { x: 110, y: 100 },
      ],
      [
        { x: 80, y: 100 },
        { x: 120, y: 100 },
      ],
    );
    expect(zoomed.scale).toBeCloseTo(2);
    const panned = pinchView(
      view,
      [
        { x: 90, y: 100 },
        { x: 110, y: 100 },
      ],
      [
        { x: 120, y: 130 },
        { x: 140, y: 130 },
      ],
    );
    expect(panned.scale).toBeCloseTo(1);
    expect(panned.x).toBeCloseTo(30);
    expect(panned.y).toBeCloseTo(30);
  });

  test("fit centres the bounds", () => {
    const view = fitView(
      { x: 0, y: 0, width: 1000, height: 500 },
      { width: 548, height: 400 },
      24,
    );
    expect(view.scale).toBeCloseTo(0.5);
    expect(view.x).toBeCloseTo(24);
    expect(view.y).toBeCloseTo(75);
  });

  test("fitting leaves free what floats over the map", () => {
    const view = fitView(
      { x: 0, y: 0, width: 1000, height: 500 },
      { width: 648, height: 460 },
      24,
      { left: 100, bottom: 60 },
    );
    expect(view.scale).toBeCloseTo(0.5);
    expect(view.x).toBeCloseTo(124);
    expect(view.y).toBeCloseTo(75);
  });

  test("visible bounds are in map units", () => {
    expect(
      visibleBounds({ x: -100, y: -50, scale: 2 }, { width: 400, height: 200 }),
    ).toEqual({ x: 50, y: 25, width: 200, height: 100 });
  });

  test("grid lines follow the offset", () => {
    expect(gridLines(0, 100, 50, 10)).toEqual([10, 60]);
    expect(gridLines(-20, 20, 10, 0)).toEqual([-20, -10, 0, 10, 20]);
    expect(gridLines(0, 10, 0, 0)).toEqual([]);
  });
});

describe("contentBounds", () => {
  test("an empty scene shows 20 x 15 cells", () => {
    expect(contentBounds({ gridSize: 70, tokens: [], drawings: [] })).toEqual({
      x: 0,
      y: 0,
      width: 1400,
      height: 1050,
    });
  });

  test("it covers tokens and drawings, with a minimum size", () => {
    const bounds = contentBounds({
      gridSize: 10,
      tokens: [{ x: 100, y: 100, width: 10, height: 10 }],
      drawings: [{ data: { kind: "circle", x: 500, y: 300, radius: 50 } }],
    });
    expect(bounds.x).toBe(100);
    expect(bounds.y).toBe(100);
    expect(bounds.width).toBe(450);
    expect(bounds.height).toBe(250);
  });
});

describe("grid adjustment", () => {
  const saved = { size: 70, offsetX: 0, offsetY: 0 };

  test("the cell size stays between the minimum and the maximum, in whole units", () => {
    expect(clampGridSize(3, 70)).toBe(GRID_MIN);
    expect(clampGridSize(8, 70)).toBe(8);
    expect(clampGridSize(1000, 70)).toBe(1000);
    expect(clampGridSize(5000, 70)).toBe(GRID_MAX);
    expect(clampGridSize(70.6, 50)).toBe(71);
    expect(clampGridSize(Number.NaN, 50)).toBe(50);
    expect(clampGridSize(Infinity, 50)).toBe(50);
  });

  test("an offset wraps inside one cell, never below 0 and never -0", () => {
    expect(wrapOffset(0, 100)).toBe(0);
    expect(wrapOffset(130, 100)).toBe(30);
    expect(wrapOffset(-1, 100)).toBe(99);
    expect(Object.is(wrapOffset(-100, 100), 0)).toBe(true);
    expect(wrapOffset(Number.NaN, 100)).toBe(0);
  });

  test("normalising keeps a valid size and wraps the offsets to it", () => {
    expect(normalizeGrid({ size: 2, offsetX: 20, offsetY: -3 }, saved)).toEqual(
      { size: 8, offsetX: 4, offsetY: 5 },
    );
    expect(
      normalizeGrid({ size: Number.NaN, offsetX: 1, offsetY: 2 }, saved),
    ).toEqual({ size: 70, offsetX: 1, offsetY: 2 });
  });

  test("an empty or broken box keeps the saved number", () => {
    expect(parseGridNumber("", 12)).toBe(12);
    expect(parseGridNumber("  ", 12)).toBe(12);
    expect(parseGridNumber("abc", 12)).toBe(12);
    expect(parseGridNumber("45", 12)).toBe(45);
  });

  test("arrows move the offset by 1, by 10 with Shift, and wrap", () => {
    const draft = { size: 100, offsetX: 0, offsetY: 5 };
    expect(nudgeGrid(draft, "ArrowRight", false)).toEqual({
      size: 100,
      offsetX: 1,
      offsetY: 5,
    });
    expect(nudgeGrid(draft, "ArrowLeft", false)?.offsetX).toBe(99);
    expect(nudgeGrid(draft, "ArrowDown", true)?.offsetY).toBe(15);
    expect(nudgeGrid(draft, "ArrowUp", true)?.offsetY).toBe(95);
    expect(nudgeGrid(draft, "a", false)).toBeNull();
    expect(nudgeGrid(draft, "Enter", true)).toBeNull();
  });

  test("only what changed is sent, and nothing if nothing changed", () => {
    expect(gridChanges(saved, saved)).toBeNull();
    expect(gridChanges(saved, { ...saved, size: 100 })).toEqual({
      gridSize: 100,
    });
    expect(gridChanges(saved, { size: 70, offsetX: 4, offsetY: 9 })).toEqual({
      gridOffsetX: 4,
      gridOffsetY: 9,
    });
  });
});

describe("visible grid lines while adjusting", () => {
  test("a new size and offset change which lines fall in the view", () => {
    // View of a 0..300 slice of the map.
    expect(gridLines(0, 300, 100, 0)).toEqual([0, 100, 200, 300]);
    expect(gridLines(0, 300, 100, 25)).toEqual([25, 125, 225]);
    expect(gridLines(0, 300, 8, 0)).toHaveLength(38);
    // A size at the maximum still draws, and the line at the offset is included.
    expect(gridLines(0, 2000, 1000, 40)).toEqual([40, 1040]);
  });
});
