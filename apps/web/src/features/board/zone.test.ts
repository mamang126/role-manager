import { describe, expect, test } from "bun:test";
import {
  checkZone,
  effectiveZone,
  letterbox,
  parseZoneNumber,
  rectFromCorners,
  sameZone,
  zoneView,
} from "./zone";

describe("letterbox", () => {
  test("a zone with the screen's proportions fills it", () => {
    expect(
      letterbox({ width: 960, height: 540 }, { width: 1920, height: 1080 }),
    ).toEqual({
      x: 0,
      y: 0,
      width: 1920,
      height: 1080,
      scale: 2,
    });
  });

  test("a tall zone on a wide screen leaves bars at the sides", () => {
    const box = letterbox(
      { width: 500, height: 1000 },
      { width: 1920, height: 1080 },
    );
    expect(box.scale).toBeCloseTo(1.08);
    expect(box).toMatchObject({ x: 690, y: 0, width: 540, height: 1080 });
  });

  test("a wide zone on a tall screen leaves bars above and below", () => {
    const box = letterbox(
      { width: 1000, height: 250 },
      { width: 800, height: 1280 },
    );
    expect(box).toMatchObject({
      x: 0,
      y: 540,
      width: 800,
      height: 200,
      scale: 0.8,
    });
  });

  test("a zone on the edge of the map is just a zone: only its size counts", () => {
    const edge = { x: 700, y: 500, width: 100, height: 100 };
    expect(letterbox(edge, { width: 1000, height: 600 })).toMatchObject({
      x: 200,
      y: 0,
      width: 600,
      height: 600,
      scale: 6,
    });
  });

  test("the scale is not clamped: eight units on a big screen is a big zoom", () => {
    expect(
      letterbox({ width: 8, height: 8 }, { width: 1920, height: 1080 }).scale,
    ).toBe(135);
  });

  test("an empty viewport or zone gives an empty box", () => {
    expect(
      letterbox({ width: 10, height: 10 }, { width: 0, height: 100 }).width,
    ).toBe(0);
    expect(
      letterbox({ width: 0, height: 10 }, { width: 100, height: 100 }).width,
    ).toBe(0);
  });
});

describe("zoneView", () => {
  test("puts the zone's corner at the canvas corner when the proportions match", () => {
    expect(
      zoneView(
        { x: 700, y: 500, width: 100, height: 100 },
        { width: 600, height: 600 },
      ),
    ).toEqual({
      scale: 6,
      x: -4200,
      y: -3000,
    });
  });

  test("with a letterboxed canvas the zone fills it exactly", () => {
    const zone = { x: 10, y: 20, width: 300, height: 200 };
    const box = letterbox(zone, { width: 1000, height: 1000 });
    const view = zoneView(zone, box);
    expect(zone.x * view.scale + view.x).toBeCloseTo(0);
    expect(zone.y * view.scale + view.y).toBeCloseTo(0, 0);
    expect((zone.x + zone.width) * view.scale + view.x).toBeCloseTo(
      box.width,
      0,
    );
    expect((zone.y + zone.height) * view.scale + view.y).toBeCloseTo(
      box.height,
      0,
    );
  });
});

describe("effectiveZone", () => {
  const map = { width: 800, height: 600 };
  test("no zone, or a zone with no map, is used as it is", () => {
    expect(effectiveZone(null, map)).toBeNull();
    const z = { x: -50, y: 0, width: 100, height: 100 };
    expect(effectiveZone(z, null)).toBe(z);
  });
  test("a zone inside the map, even on its edge, is kept", () => {
    const z = { x: 400, y: 300, width: 400, height: 300 };
    expect(effectiveZone(z, map)).toEqual(z);
  });
  test("a zone that sticks out is cut at the map's edge", () => {
    expect(
      effectiveZone({ x: 700, y: 500, width: 400, height: 400 }, map),
    ).toEqual({
      x: 700,
      y: 500,
      width: 100,
      height: 100,
    });
  });
  test("a zone with nothing of the map in it shows the whole map", () => {
    expect(
      effectiveZone({ x: 900, y: 0, width: 100, height: 100 }, map),
    ).toBeNull();
  });
});

describe("checkZone", () => {
  const map = { width: 800, height: 600 };
  const rect = { x: 10, y: 20, width: 300, height: 200 };

  test("accepts a zone inside the map, at its edges included", () => {
    expect(checkZone(rect, map)).toEqual({ ok: true, rect });
    expect(checkZone({ x: 0, y: 0, width: 800, height: 600 }, map).ok).toBe(
      true,
    );
    expect(checkZone({ x: 700, y: 500, width: 100, height: 100 }, map).ok).toBe(
      true,
    );
  });
  test("rounds to whole units", () => {
    expect(
      checkZone({ x: 10.4, y: 20.6, width: 300.2, height: 200.5 }, map),
    ).toEqual({
      ok: true,
      rect: { x: 10, y: 21, width: 300, height: 201 },
    });
  });
  test("refuses what is not a number, empty boxes included", () => {
    for (const bad of [
      Number.NaN,
      Infinity,
      -Infinity,
      parseZoneNumber(""),
      parseZoneNumber("abc"),
    ]) {
      expect(checkZone({ ...rect, x: bad }, map)).toEqual({
        ok: false,
        error: "notNumber",
      });
    }
    expect(parseZoneNumber(" 12 ")).toBe(12);
  });
  test("refuses sides under eight units", () => {
    expect(checkZone({ ...rect, width: 7 }, map)).toEqual({
      ok: false,
      error: "tooSmall",
    });
    expect(checkZone({ ...rect, height: 7.4 }, map)).toEqual({
      ok: false,
      error: "tooSmall",
    });
    expect(checkZone({ ...rect, width: 8, height: 8 }, map).ok).toBe(true);
  });
  test("refuses a zone outside the map, by one unit too", () => {
    expect(checkZone({ ...rect, x: -1 }, map)).toEqual({
      ok: false,
      error: "outside",
    });
    expect(checkZone({ ...rect, x: 501 }, map)).toEqual({
      ok: false,
      error: "outside",
    });
    expect(checkZone({ ...rect, y: 401 }, map)).toEqual({
      ok: false,
      error: "outside",
    });
  });
  test("without a map anything reasonable goes, but not absurd sizes", () => {
    expect(
      checkZone({ x: -500, y: 9000, width: 300, height: 200 }, null).ok,
    ).toBe(true);
    expect(checkZone({ ...rect, width: 2_000_000 }, null)).toEqual({
      ok: false,
      error: "tooLarge",
    });
    expect(checkZone({ ...rect, x: 5_000_000 }, null)).toEqual({
      ok: false,
      error: "tooLarge",
    });
  });
});

describe("rectFromCorners and sameZone", () => {
  test("any drag direction gives the same rectangle", () => {
    const want = { x: 10, y: 20, width: 30, height: 40 };
    expect(rectFromCorners({ x: 10, y: 20 }, { x: 40, y: 60 })).toEqual(want);
    expect(rectFromCorners({ x: 40, y: 60 }, { x: 10, y: 20 })).toEqual(want);
    expect(rectFromCorners({ x: 40, y: 20 }, { x: 10, y: 60 })).toEqual(want);
  });
  test("compares by value", () => {
    expect(sameZone(null, null)).toBe(true);
    expect(
      sameZone(
        { x: 1, y: 2, width: 3, height: 4 },
        { x: 1, y: 2, width: 3, height: 4 },
      ),
    ).toBe(true);
    expect(sameZone({ x: 1, y: 2, width: 3, height: 4 }, null)).toBe(false);
  });
});
