import type { Bounds, View } from "./view";

/*
 * The zone of the map the screen shows (F4-12). Pure math, in map units (D-70): where the
 * canvas goes on the screen, the view that fills it, and the checks the game master's form
 * does before sending anything. The server checks again.
 */

export type ZoneRect = Bounds;

/** Same as `BOARD_MIN_VIEW_SIZE` and `BOARD_MAX_COORDINATE` in `protocol`. */
export const ZONE_MIN_SIZE = 8;
export const ZONE_MAX_COORDINATE = 1_000_000;

/** A box in pixels inside a viewport, and how many pixels one map unit takes in it. */
export interface Letterbox {
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
}

/**
 * Where a canvas that shows `zone` whole goes on a viewport: as large as it can be, with
 * the zone's proportions, centred. What is left over is the bars. No clamp of the scale: a
 * small zone on a big screen is a big zoom, and it is the game master's choice.
 */
export function letterbox(
  zone: Pick<ZoneRect, "width" | "height">,
  viewport: { width: number; height: number },
): Letterbox {
  if (
    !(zone.width > 0) ||
    !(zone.height > 0) ||
    !(viewport.width > 0) ||
    !(viewport.height > 0)
  ) {
    return { x: 0, y: 0, width: 0, height: 0, scale: 1 };
  }
  const scale = Math.min(
    viewport.width / zone.width,
    viewport.height / zone.height,
  );
  const width = Math.round(zone.width * scale);
  const height = Math.round(zone.height * scale);
  return {
    x: Math.round((viewport.width - width) / 2),
    y: Math.round((viewport.height - height) / 2),
    width,
    height,
    scale,
  };
}

/** The stage transform that fills a canvas of `canvas` pixels with `zone`, edge to edge. */
export function zoneView(
  zone: ZoneRect,
  canvas: { width: number; height: number },
): View {
  const scale = Math.min(
    canvas.width / zone.width,
    canvas.height / zone.height,
  );
  return {
    scale,
    x: (canvas.width - zone.width * scale) / 2 - zone.x * scale,
    y: (canvas.height - zone.height * scale) / 2 - zone.y * scale,
  };
}

/**
 * The zone the screen can really show: the part of it that lies on the map. A map that was
 * changed after the zone was chosen may be smaller; with nothing left, or no zone, the
 * whole map shows (`null`). Without a map the zone is used as it is.
 */
export function effectiveZone(
  zone: ZoneRect | null,
  map: { width: number; height: number } | null,
): ZoneRect | null {
  if (zone === null) return null;
  if (map === null) return zone;
  const x = Math.max(0, zone.x);
  const y = Math.max(0, zone.y);
  const right = Math.min(map.width, zone.x + zone.width);
  const bottom = Math.min(map.height, zone.y + zone.height);
  if (right - x < 1 || bottom - y < 1) return null;
  return { x, y, width: right - x, height: bottom - y };
}

export type ZoneError = "notNumber" | "tooSmall" | "tooLarge" | "outside";

export type ZoneCheck =
  { ok: true; rect: ZoneRect } | { ok: false; error: ZoneError };

/** Reads a number box. Empty or not a number is `NaN`, which `checkZone` refuses. */
export function parseZoneNumber(text: string): number {
  if (text.trim() === "") return Number.NaN;
  return Number(text);
}

/**
 * Whether four numbers are a zone the server would accept: finite, at least
 * `ZONE_MIN_SIZE` on each side, not absurdly large, and inside the map when there is one.
 * Values are rounded to whole map units.
 */
export function checkZone(
  values: { x: number; y: number; width: number; height: number },
  map: { width: number; height: number } | null,
): ZoneCheck {
  const all = [values.x, values.y, values.width, values.height];
  if (!all.every(Number.isFinite)) return { ok: false, error: "notNumber" };
  const rect = {
    x: Math.round(values.x),
    y: Math.round(values.y),
    width: Math.round(values.width),
    height: Math.round(values.height),
  };
  if (rect.width < ZONE_MIN_SIZE || rect.height < ZONE_MIN_SIZE) {
    return { ok: false, error: "tooSmall" };
  }
  if (
    Math.abs(rect.x) > ZONE_MAX_COORDINATE ||
    Math.abs(rect.y) > ZONE_MAX_COORDINATE ||
    rect.width > ZONE_MAX_COORDINATE ||
    rect.height > ZONE_MAX_COORDINATE
  ) {
    return { ok: false, error: "tooLarge" };
  }
  if (
    map &&
    (rect.x < 0 ||
      rect.y < 0 ||
      rect.x + rect.width > map.width ||
      rect.y + rect.height > map.height)
  ) {
    return { ok: false, error: "outside" };
  }
  return { ok: true, rect };
}

/** The rectangle between two corners, whichever way it was dragged, in whole map units. */
export function rectFromCorners(
  a: { x: number; y: number },
  b: { x: number; y: number },
): ZoneRect {
  const x = Math.round(Math.min(a.x, b.x));
  const y = Math.round(Math.min(a.y, b.y));
  return {
    x,
    y,
    width: Math.round(Math.max(a.x, b.x)) - x,
    height: Math.round(Math.max(a.y, b.y)) - y,
  };
}

export const sameZone = (a: ZoneRect | null, b: ZoneRect | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.x === b.x &&
    a.y === b.y &&
    a.width === b.width &&
    a.height === b.height);
