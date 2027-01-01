import { describe, expect, test } from "bun:test";
import {
  BIG_STEP_CELLS,
  centeredPosition,
  characterColor,
  clampCells,
  hitToken,
  settlePosition,
  snapPosition,
  snapValue,
  stepPosition,
  TOKEN_COLORS,
} from "./tokenGeometry";
import { freeSpot, labelFontSize, nextName } from "./tokenGeometry";

const cell = (x: number, y: number, side: number) => ({
  x,
  y,
  width: side,
  height: side,
});

describe("quick tokens", () => {
  test("numbers names after the highest one taken", () => {
    expect(nextName("Orco", [])).toBe("Orco");
    expect(nextName("Orco", ["Orco"])).toBe("Orco 2");
    expect(nextName("Orco", ["Orco 4", "Orco jefe"])).toBe("Orco 5");
  });

  test("finds a free square next to a taken one", () => {
    expect(freeSpot({ x: 0, y: 0 }, [], 70)).toEqual({ x: 0, y: 0 });
    const spot = freeSpot({ x: 0, y: 0 }, [cell(0, 0, 70)], 70);
    expect(Math.max(Math.abs(spot.x), Math.abs(spot.y))).toBe(70);
  });

  test("a large token takes up all of its squares", () => {
    const large = cell(-70, -70, 210);
    const spot = freeSpot({ x: 0, y: 0 }, [large], 70);
    expect(Math.max(Math.abs(spot.x), Math.abs(spot.y))).toBe(140);
  });
});

describe("token labels", () => {
  test("a short name is as large as usual", () => {
    expect(labelFontSize("Orco", 70, 70)).toBeCloseTo(19.6);
  });

  test("a long name gets smaller, down to a limit", () => {
    const long = labelFontSize("Esqueleto arquero", 70, 70);
    expect(long).toBeLessThan(19.6);
    expect(long).toBeGreaterThanOrEqual(10.5);
    expect(labelFontSize("Supercalifragilisticoespialidoso", 70, 70)).toBe(
      10.5,
    );
  });
});

const grid = { size: 70, offsetX: 0, offsetY: 0 };

describe("snapValue", () => {
  test("goes to the nearest line, and a tie goes up", () => {
    expect(snapValue(0, 70, 0)).toBe(0);
    expect(snapValue(34, 70, 0)).toBe(0);
    expect(snapValue(35, 70, 0)).toBe(70);
    expect(snapValue(36, 70, 0)).toBe(70);
    expect(snapValue(104, 70, 0)).toBe(70);
    expect(snapValue(105, 70, 0)).toBe(140);
  });

  test("negative values: the nearest line, never -0", () => {
    expect(snapValue(-34, 70, 0)).toBe(0);
    expect(Object.is(snapValue(-34, 70, 0), 0)).toBe(true);
    expect(Object.is(snapValue(-35, 70, 0), 0)).toBe(true);
    expect(snapValue(-36, 70, 0)).toBe(-70);
    expect(snapValue(-100, 70, 0)).toBe(-70);
    expect(snapValue(-1000, 70, 0)).toBe(-980);
  });

  test("the grid offset moves the lines", () => {
    // Lines at 13, 83, 153...
    expect(snapValue(0, 70, 13)).toBe(13);
    expect(snapValue(47, 70, 13)).toBe(13);
    expect(snapValue(49, 70, 13)).toBe(83);
    expect(snapValue(-30, 70, 13)).toBe(-57);
    expect(snapValue(-20, 70, 13)).toBe(13);
  });

  test("borders: the largest allowed coordinate and a tiny cell", () => {
    expect(snapValue(1_000_000, 100, 0)).toBe(1_000_000);
    expect(snapValue(1_000_000, 70, 0)).toBe(Math.round(1_000_000 / 70) * 70);
    expect(snapValue(5, 8, 0)).toBe(8);
    expect(snapValue(3.9, 8, 0)).toBe(0);
  });

  test("without a usable cell the value stays", () => {
    expect(snapValue(33, 0, 0)).toBe(33);
    expect(snapValue(33, -5, 0)).toBe(33);
    expect(snapValue(Number.NaN, 70, 0)).toBeNaN();
  });

  test("snapping twice changes nothing", () => {
    for (const v of [-123.4, -35, 0, 17, 35.5, 999]) {
      const once = snapValue(v, 70, 13);
      expect(snapValue(once, 70, 13)).toBe(once);
    }
  });
});

describe("positions", () => {
  test("snapPosition snaps both axes with their own offset", () => {
    expect(
      snapPosition({ x: 40, y: 40 }, { size: 50, offsetX: 10, offsetY: 0 }),
    ).toEqual({ x: 60, y: 50 });
  });

  test("settlePosition snaps only when asked and stays in range", () => {
    expect(settlePosition({ x: 40, y: 100 }, grid, true)).toEqual({
      x: 70,
      y: 70,
    });
    expect(settlePosition({ x: 40, y: 100 }, grid, false)).toEqual({
      x: 40,
      y: 100,
    });
    expect(
      settlePosition({ x: 5_000_000, y: -5_000_000 }, grid, false),
    ).toEqual({ x: 1_000_000, y: -1_000_000 });
  });

  test("a step is one cell with snapping and one unit without", () => {
    expect(stepPosition({ x: 70, y: 70 }, 1, 0, 1, grid, true)).toEqual({
      x: 140,
      y: 70,
    });
    expect(stepPosition({ x: 70, y: 70 }, 0, -1, 1, grid, true)).toEqual({
      x: 70,
      y: 0,
    });
    expect(stepPosition({ x: 70, y: 70 }, -1, 0, 1, grid, false)).toEqual({
      x: 69,
      y: 70,
    });
  });

  test("a big step is five cells or five units, and can cross zero", () => {
    expect(
      stepPosition({ x: 70, y: 0 }, -1, 0, BIG_STEP_CELLS, grid, true),
    ).toEqual({ x: -280, y: 0 });
    expect(
      stepPosition({ x: 0, y: 0 }, 0, 1, BIG_STEP_CELLS, grid, false),
    ).toEqual({ x: 0, y: 5 });
  });

  test("a step of a token that is off the grid lands on a line", () => {
    expect(stepPosition({ x: 100, y: 30 }, 1, 0, 1, grid, true)).toEqual({
      x: 140,
      y: 0,
    });
  });

  test("a step never leaves the allowed range", () => {
    expect(
      stepPosition({ x: 999_999, y: 0 }, 1, 0, BIG_STEP_CELLS, grid, false),
    ).toEqual({ x: 1_000_000, y: 0 });
  });

  test("a new token is centred on the point and snapped", () => {
    // Centre (350, 350), token of one cell: corner at (315, 315) = 4.5 cells, a tie that goes up.
    expect(centeredPosition({ x: 350, y: 350 }, 70, grid, true)).toEqual({
      x: 350,
      y: 350,
    });
    expect(centeredPosition({ x: 350, y: 350 }, 70, grid, false)).toEqual({
      x: 315,
      y: 315,
    });
  });
});

describe("hitToken", () => {
  const tokens = [
    { id: "under", x: 0, y: 0, width: 100, height: 100 },
    { id: "over", x: 50, y: 50, width: 100, height: 100 },
  ];
  test("the topmost wins, and edges count", () => {
    expect(hitToken(tokens, { x: 60, y: 60 })?.id).toBe("over");
    expect(hitToken(tokens, { x: 10, y: 10 })?.id).toBe("under");
    expect(hitToken(tokens, { x: 150, y: 150 })?.id).toBe("over");
    expect(hitToken(tokens, { x: 0, y: 0 })?.id).toBe("under");
  });
  test("nothing under the point", () => {
    expect(hitToken(tokens, { x: 151, y: 150 })).toBeUndefined();
    expect(hitToken(tokens, { x: -1, y: 0 })).toBeUndefined();
    expect(hitToken([], { x: 0, y: 0 })).toBeUndefined();
  });
});

describe("colours and sizes", () => {
  test("a character always gets the same colour, from the palette", () => {
    const values: string[] = TOKEN_COLORS.map((c) => c.value);
    expect(characterColor("abc")).toBe(characterColor("abc"));
    expect(values).toContain(characterColor("abc"));
    expect(values).toContain(characterColor(""));
  });

  test("sizes in cells stay between half a cell and ten", () => {
    expect(clampCells(2, 1)).toBe(2);
    expect(clampCells(0.1, 1)).toBe(0.5);
    expect(clampCells(99, 1)).toBe(10);
    expect(clampCells(Number.NaN, 3)).toBe(3);
  });
});
