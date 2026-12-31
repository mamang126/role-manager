import { describe, expect, test } from "bun:test";
import {
  BOARD_MAX_COORDINATE,
  BOARD_MAX_STROKE_POINTS,
  DrawingAddIntentSchema,
  DrawingDataSchema,
} from "@role-manager/protocol";
import type { BoardDrawing } from "./boardState";
import {
  DRAWING_COLORS,
  DRAWING_THICKNESSES,
  arrowBarbs,
  arrowHeadSize,
  distanceToSegment,
  hitDrawing,
  shapeFromDrag,
  simplifyPath,
  simplifyStroke,
  simplifyTolerance,
  tidy,
} from "./drawingGeometry";

const pts = (...xy: [number, number][]) => xy.map(([x, y]) => ({ x, y }));

const drawing = (
  id: string,
  data: BoardDrawing["data"],
  thickness = 4,
): BoardDrawing => ({ id, data, color: "#dc2626", thickness });

describe("simplifying a path (Ramer-Douglas-Peucker)", () => {
  test("a straight line of many points shrinks to its two ends", () => {
    const line = Array.from({ length: 100 }, (_, i) => ({ x: i, y: 2 * i }));
    expect(simplifyPath(line, 0.5)).toEqual([line[0]!, line[99]!]);
  });

  test("a corner is kept, and what is within the tolerance of it is dropped", () => {
    const path = pts([0, 0], [5, 0.2], [10, 0], [10, 5], [10, 10]);
    expect(simplifyPath(path, 0.5)).toEqual(pts([0, 0], [10, 0], [10, 10]));
  });

  test("the tolerance decides: a bump of 3 units stays at 1, goes at 4", () => {
    const path = pts([0, 0], [5, 3], [10, 0]);
    expect(simplifyPath(path, 1)).toHaveLength(3);
    expect(simplifyPath(path, 4)).toHaveLength(2);
  });

  test("fewer than three points come back as they are", () => {
    expect(simplifyPath([], 1)).toEqual([]);
    expect(simplifyPath(pts([1, 1]), 1)).toEqual(pts([1, 1]));
    expect(simplifyPath(pts([1, 1], [2, 2]), 1)).toEqual(pts([1, 1], [2, 2]));
  });

  test("a closed loop (first point equal to the last) keeps its shape", () => {
    const loop = pts([0, 0], [10, 0], [10, 10], [0, 10], [0, 0]);
    expect(simplifyPath(loop, 0.5)).toEqual(loop);
  });

  test("a very long path does not overflow the stack", () => {
    const long = Array.from({ length: 50_000 }, (_, i) => ({
      x: i,
      y: Math.sin(i / 50) * 100,
    }));
    const result = simplifyPath(long, 0.5);
    expect(result[0]).toEqual(long[0]!);
    expect(result.at(-1)).toEqual(long.at(-1)!);
  });
});

describe("the tolerance follows the zoom", () => {
  test("half a screen pixel, in map units", () => {
    expect(simplifyTolerance(1)).toBe(0.5);
    expect(simplifyTolerance(0.25)).toBe(2);
    expect(simplifyTolerance(2)).toBe(0.25);
  });

  test("a bump of 1 unit is lost when zoomed out and kept when zoomed in", () => {
    const bump = pts([0, 0], [50, 1], [100, 0]).map((p) => p);
    // Zoomed out (scale 0.25): tolerance 2 map units, the bump is under it.
    expect(simplifyStroke(bump, 0.25)).toEqual([
      [0, 0],
      [100, 0],
    ]);
    // Zoomed in (scale 4): tolerance 0.125, the bump shows.
    expect(simplifyStroke(bump, 4)).toHaveLength(3);
  });
});

describe("a freehand stroke ready to send", () => {
  test("keeps the first and the last point, rounded to a tenth", () => {
    const raw = [
      { x: 0.04, y: 0.06 },
      { x: 50, y: 0 },
      { x: 100.449, y: 100.451 },
    ];
    const result = simplifyStroke(raw, 1)!;
    expect(result[0]).toEqual([0, 0.1]);
    expect(result.at(-1)).toEqual([100.4, 100.5]);
  });

  test("fewer than two points is not a stroke", () => {
    expect(simplifyStroke([], 1)).toBeNull();
    expect(simplifyStroke([{ x: 1, y: 1 }], 1)).toBeNull();
    // Repeated presses of the same place are one point.
    expect(
      simplifyStroke(
        [
          { x: 1, y: 1 },
          { x: 1, y: 1 },
          { x: 1.01, y: 1.01 },
        ],
        1,
      ),
    ).toBeNull();
  });

  test("never more than the protocol allows, with ends kept, and it validates", () => {
    // A zig-zag of 6000 points that RDP cannot shrink at half a pixel.
    const zigzag = Array.from({ length: 6000 }, (_, i) => ({
      x: i * 3,
      y: i % 2 === 0 ? 0 : 40,
    }));
    const result = simplifyStroke(zigzag, 1)!;
    expect(result.length).toBeLessThanOrEqual(BOARD_MAX_STROKE_POINTS);
    expect(result[0]).toEqual([0, 0]);
    expect(result.at(-1)).toEqual([zigzag.at(-1)!.x, zigzag.at(-1)!.y]);
    expect(
      DrawingDataSchema.safeParse({ kind: "stroke", points: result }).success,
    ).toBe(true);
  });

  test("the limit can be forced low, and the ends still stay", () => {
    const wave = Array.from({ length: 300 }, (_, i) => ({
      x: i,
      y: Math.sin(i) * 30,
    }));
    const result = simplifyStroke(wave, 1, 10)!;
    expect(result.length).toBeLessThanOrEqual(10);
    expect(result[0]).toEqual([0, tidy(wave[0]!.y)]);
    expect(result.at(-1)![0]).toBe(299);
  });

  test("coordinates outside the allowed range are clamped, so the message stays valid", () => {
    const result = simplifyStroke(
      [
        { x: -5e9, y: 0 },
        { x: 5e9, y: 10 },
      ],
      1,
    )!;
    expect(result).toEqual([
      [-BOARD_MAX_COORDINATE, 0],
      [BOARD_MAX_COORDINATE, 10],
    ]);
  });

  test("a full add intent with the result passes the protocol", () => {
    const points = simplifyStroke(
      Array.from({ length: 50 }, (_, i) => ({ x: i * 7, y: i * i })),
      1,
    )!;
    const intent = {
      type: "drawing.add",
      roomId: "r",
      sceneId: "s",
      requestId: "w1",
      expectedRevision: 3,
      data: { kind: "stroke", points },
      color: "#dc2626",
      thickness: 10,
    };
    expect(DrawingAddIntentSchema.safeParse(intent).success).toBe(true);
  });
});

describe("shapes from a drag", () => {
  const origin = { x: 100, y: 100 };

  test("a line goes from where it started to where it ended", () => {
    expect(shapeFromDrag("line", origin, { x: 200, y: 150 }, 1)).toEqual({
      kind: "line",
      from: [100, 100],
      to: [200, 150],
    });
  });

  test("a rectangle is normalised whichever corner it is dragged from", () => {
    expect(shapeFromDrag("rectangle", origin, { x: 40, y: 30 }, 1)).toEqual({
      kind: "rectangle",
      x: 40,
      y: 30,
      width: 60,
      height: 70,
    });
  });

  test("a circle is dragged from its centre", () => {
    expect(shapeFromDrag("circle", origin, { x: 130, y: 140 }, 1)).toEqual({
      kind: "circle",
      x: 100,
      y: 100,
      radius: 50,
    });
  });

  test("a tap, or a drag under 3 screen pixels, makes nothing", () => {
    for (const tool of ["line", "rectangle", "circle"] as const) {
      expect(shapeFromDrag(tool, origin, origin, 1)).toBeNull();
      expect(shapeFromDrag(tool, origin, { x: 101, y: 101 }, 1)).toBeNull();
    }
    // The same 1 map unit is 4 pixels when zoomed in: that is a drag.
    expect(shapeFromDrag("line", origin, { x: 101, y: 101 }, 4)).not.toBeNull();
  });

  test("a rectangle with no width or height is not made, and the rest validate", () => {
    expect(
      shapeFromDrag("rectangle", origin, { x: 200, y: 100 }, 1),
    ).toBeNull();
    for (const tool of ["line", "rectangle", "circle"] as const) {
      const data = shapeFromDrag(tool, origin, { x: 300, y: 250 }, 1);
      expect(DrawingDataSchema.safeParse(data).success).toBe(true);
    }
  });
});

describe("what the eraser touches", () => {
  const stroke = drawing("s", {
    kind: "stroke",
    points: [
      [0, 0],
      [100, 0],
      [100, 100],
    ],
  });
  const rect = drawing("r", {
    kind: "rectangle",
    x: 200,
    y: 200,
    width: 200,
    height: 100,
  });
  const circle = drawing("c", { kind: "circle", x: 600, y: 600, radius: 100 });
  const line = drawing("l", { kind: "line", from: [0, 300], to: [100, 300] });
  const all = [stroke, rect, circle, line];

  test("distance to a segment, including past its ends", () => {
    expect(
      distanceToSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 }),
    ).toBe(3);
    expect(
      distanceToSegment({ x: 13, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 }),
    ).toBe(5);
    expect(
      distanceToSegment({ x: 3, y: 4 }, { x: 0, y: 0 }, { x: 0, y: 0 }),
    ).toBe(5);
  });

  test("a stroke is hit within the tolerance plus half its width, and not beyond", () => {
    expect(hitDrawing(all, { x: 50, y: 8 }, 10)?.id).toBe("s");
    // Tolerance 10 + half the width (2) = 12.
    expect(hitDrawing(all, { x: 50, y: 12 }, 10)?.id).toBe("s");
    expect(hitDrawing(all, { x: 50, y: 13 }, 10)).toBeUndefined();
  });

  test("the tolerance is in map units: the same press misses when zoomed in", () => {
    const press = { x: 50, y: 20 };
    // Zoomed out: 10 screen pixels are 40 map units.
    expect(hitDrawing(all, press, 10 / 0.25)?.id).toBe("s");
    // Zoomed in: 10 screen pixels are 2.5 map units.
    expect(hitDrawing(all, press, 10 / 4)).toBeUndefined();
  });

  test("a line is hit along its length and just past its end", () => {
    expect(hitDrawing(all, { x: 50, y: 305 }, 8)?.id).toBe("l");
    expect(hitDrawing(all, { x: 106, y: 300 }, 8)?.id).toBe("l");
    expect(hitDrawing(all, { x: 120, y: 300 }, 8)).toBeUndefined();
  });

  test("a rectangle and a circle are hit on their border", () => {
    expect(hitDrawing(all, { x: 300, y: 203 }, 8)?.id).toBe("r");
    expect(hitDrawing(all, { x: 395, y: 250 }, 8)?.id).toBe("r");
    expect(hitDrawing(all, { x: 600 + 99, y: 600 }, 8)?.id).toBe("c");
    expect(hitDrawing(all, { x: 600, y: 700 + 5 }, 8)?.id).toBe("c");
    // Outside, away from the border.
    expect(hitDrawing(all, { x: 450, y: 250 }, 8)).toBeUndefined();
    expect(hitDrawing(all, { x: 600, y: 720 }, 8)).toBeUndefined();
  });

  test("inside a shape counts for a tap, and not for a sweep", () => {
    const inside = { x: 300, y: 250 };
    expect(hitDrawing(all, inside, 8)?.id).toBe("r");
    expect(hitDrawing(all, { x: 600, y: 600 }, 8)?.id).toBe("c");
    expect(hitDrawing(all, inside, 8, { interior: false })).toBeUndefined();
  });

  test("a line under a shape's inside wins over the shape's inside", () => {
    const big = drawing("big", {
      kind: "rectangle",
      x: 0,
      y: 0,
      width: 1000,
      height: 1000,
    });
    const small = drawing("small", {
      kind: "line",
      from: [300, 300],
      to: [400, 300],
    });
    expect(hitDrawing([big, small], { x: 350, y: 302 }, 8)?.id).toBe("small");
    // Drawn the other way round it is the same: the line is the one touched.
    expect(hitDrawing([small, big], { x: 350, y: 302 }, 8)?.id).toBe("small");
  });

  test("of two within reach, the nearest; on a tie, the last one drawn", () => {
    const a = drawing("a", { kind: "line", from: [0, 0], to: [100, 0] });
    const b = drawing("b", { kind: "line", from: [0, 6], to: [100, 6] });
    expect(hitDrawing([a, b], { x: 50, y: 4 }, 8)?.id).toBe("b");
    expect(hitDrawing([a, b], { x: 50, y: 1 }, 8)?.id).toBe("a");
    const twin = { ...a, id: "twin" };
    expect(hitDrawing([a, twin], { x: 50, y: 2 }, 8)?.id).toBe("twin");
  });

  test("drawings that are to be skipped are not found", () => {
    expect(
      hitDrawing(all, { x: 50, y: 0 }, 8, { skip: (d) => d.id === "s" }),
    ).toBeUndefined();
    expect(hitDrawing([], { x: 0, y: 0 }, 8)).toBeUndefined();
  });
});

describe("the palette", () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: number, b: number) =>
    (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

  test("eight colours, each at 3:1 or more against white and against black", () => {
    expect(DRAWING_COLORS).toHaveLength(8);
    expect(new Set(DRAWING_COLORS.map((c) => c.value)).size).toBe(8);
    for (const { value } of DRAWING_COLORS) {
      const l = luminance(value);
      expect(contrast(l, 1)).toBeGreaterThanOrEqual(3);
      expect(contrast(l, 0)).toBeGreaterThanOrEqual(3);
    }
  });

  test("three or four thicknesses, in growing order, each one valid for the protocol", () => {
    expect(DRAWING_THICKNESSES.length).toBeGreaterThanOrEqual(3);
    expect(DRAWING_THICKNESSES.length).toBeLessThanOrEqual(4);
    const values = DRAWING_THICKNESSES.map((t) => t.value);
    expect([...values].sort((a, b) => a - b)).toEqual(values);
    for (const v of values) expect(v).toBeGreaterThan(0);
  });
});

describe("arrows", () => {
  const origin = { x: 0, y: 0 };

  test("a drag makes an arrow that points where it ends", () => {
    expect(shapeFromDrag("arrow", origin, { x: 100, y: 0 }, 1)).toEqual({
      kind: "arrow",
      from: [0, 0],
      to: [100, 0],
    });
  });

  test("the head grows with the line and never outgrows the arrow", () => {
    expect(arrowHeadSize(origin, { x: 100, y: 0 }, 10)).toBe(35);
    expect(arrowHeadSize(origin, { x: 8, y: 0 }, 10)).toBe(8);
    const [left, right] = arrowBarbs(origin, { x: 100, y: 0 }, 10);
    expect(left).toEqual({ x: 65, y: -17.5 });
    expect(right).toEqual({ x: 65, y: 17.5 });
  });

  test("the head can be touched, not only the line", () => {
    const arrow = drawing("a", { kind: "arrow", from: [0, 0], to: [100, 0] });
    expect(hitDrawing([arrow], { x: 86, y: 9 }, 3)?.id).toBe("a");
    expect(hitDrawing([arrow], { x: 20, y: 9 }, 3)).toBeUndefined();
  });
});
