import {
  BOARD_MAX_COORDINATE,
  BOARD_MAX_STROKE_POINTS,
  type DrawingData,
} from "@role-manager/protocol";
import type { BoardDrawing } from "./boardState";
import type { Point } from "./view";

/*
 * Drawing on the board (F4-9). Pure. Everything is in map units (D-70); the screen only
 * enters through `scale`, the pixels of the screen that one map unit takes.
 */

/** What the pointer can do on the board. `select` is the F4-8 tool for tokens. */
export const BOARD_TOOLS = [
  "select",
  "stroke",
  "line",
  "arrow",
  "rectangle",
  "circle",
  "eraser",
] as const;
export type BoardTool = (typeof BOARD_TOOLS)[number];
/** The tools that make a new drawing. */
export type ShapeTool = "stroke" | "line" | "arrow" | "rectangle" | "circle";
export const isShapeTool = (tool: BoardTool): tool is ShapeTool =>
  tool !== "select" && tool !== "eraser";

/** Half a screen pixel: a stroke is simplified as much as the eye cannot tell. */
export const SIMPLIFY_SCREEN_PIXELS = 0.5;
/** How far from a drawing, in screen pixels, a press still counts as touching it. */
export const HIT_SCREEN_PIXELS = 10;
/** A press that moves less than this many screen pixels draws nothing. */
export const MIN_SHAPE_SCREEN_PIXELS = 3;
/** Raw points kept while a stroke is being drawn; a longer one just stops growing. */
export const MAX_RAW_POINTS = 20_000;

/** Eight colours that keep at least 3:1 against both white and black (maps are light or dark). */
export const DRAWING_COLORS = [
  { id: "red", value: "#dc2626" },
  { id: "orange", value: "#ea580c" },
  { id: "yellow", value: "#bf8700" },
  { id: "green", value: "#16a34a" },
  { id: "teal", value: "#0d9488" },
  { id: "blue", value: "#2563eb" },
  { id: "purple", value: "#9333ea" },
  { id: "pink", value: "#db2777" },
] as const;
export const DEFAULT_DRAWING_COLOR = DRAWING_COLORS[0].value;

/** Line widths in map units (pixels of the map image). */
export const DRAWING_THICKNESSES = [
  { id: "thin", value: 5 },
  { id: "medium", value: 10 },
  { id: "thick", value: 20 },
  { id: "heavy", value: 40 },
] as const;
export const DEFAULT_DRAWING_THICKNESS = DRAWING_THICKNESSES[1].value;

/** Rounds to a tenth of a map unit and keeps the value inside what the protocol accepts. */
export function tidy(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  const clamped = Math.max(
    -BOARD_MAX_COORDINATE,
    Math.min(BOARD_MAX_COORDINATE, rounded),
  );
  return Object.is(clamped, -0) ? 0 : clamped;
}

/** Map-unit tolerance that equals half a screen pixel at this zoom. */
export function simplifyTolerance(scale: number): number {
  return SIMPLIFY_SCREEN_PIXELS / (scale > 0 ? scale : 1);
}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared),
  );
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Length and width of an arrow head: grows with the line, never longer than the arrow. */
export function arrowHeadSize(
  from: Point,
  to: Point,
  thickness: number,
): number {
  return Math.min(thickness * 3.5, Math.hypot(to.x - from.x, to.y - from.y));
}

/** The two back corners of the head of an arrow that points at `to`. */
export function arrowBarbs(
  from: Point,
  to: Point,
  thickness: number,
): [Point, Point] {
  const size = arrowHeadSize(from, to, thickness);
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const baseX = to.x - size * Math.cos(angle);
  const baseY = to.y - size * Math.sin(angle);
  const dx = (size / 2) * Math.sin(angle);
  const dy = (size / 2) * Math.cos(angle);
  return [
    { x: baseX + dx, y: baseY - dy },
    { x: baseX - dx, y: baseY + dy },
  ];
}

/**
 * Ramer-Douglas-Peucker. Keeps the first and the last point and drops every point that is
 * within `tolerance` of the line that the kept ones draw. Iterative: a long stroke must not
 * exhaust the stack.
 */
export function simplifyPath(
  points: readonly Point[],
  tolerance: number,
): Point[] {
  const n = points.length;
  if (n <= 2) return [...points];
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    let farthest = -1;
    let farthestDistance = tolerance;
    for (let i = start + 1; i < end; i += 1) {
      const d = distanceToSegment(points[i]!, points[start]!, points[end]!);
      if (d > farthestDistance) {
        farthest = i;
        farthestDistance = d;
      }
    }
    if (farthest >= 0) {
      keep[farthest] = 1;
      stack.push([start, farthest], [farthest, end]);
    }
  }
  return points.filter((_, i) => keep[i] === 1);
}

/** Keeps `limit` points spread evenly, the first and the last among them. */
function decimate(points: readonly Point[], limit: number): Point[] {
  if (points.length <= limit) return [...points];
  const result: Point[] = [];
  for (let i = 0; i < limit; i += 1) {
    result.push(points[Math.round((i * (points.length - 1)) / (limit - 1))]!);
  }
  return result;
}

/**
 * The points a freehand stroke is saved with: rounded, without repeats, simplified with half
 * a screen pixel of tolerance at this zoom, and never more than the protocol allows (coarser
 * simplification, then even thinning). `null` when fewer than two points are left: not a stroke.
 */
export function simplifyStroke(
  raw: readonly Point[],
  scale: number,
  maxPoints: number = BOARD_MAX_STROKE_POINTS,
): [number, number][] | null {
  const tidied: Point[] = [];
  for (const p of raw) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const next = { x: tidy(p.x), y: tidy(p.y) };
    const last = tidied.at(-1);
    if (!last || last.x !== next.x || last.y !== next.y) tidied.push(next);
  }
  if (tidied.length < 2) return null;
  let tolerance = simplifyTolerance(scale);
  let points = simplifyPath(tidied, tolerance);
  // Still too many (a very long, jagged stroke): coarser, from what is left, and a last
  // resort of an even thinning. Each step costs less than the one before.
  for (let round = 0; points.length > maxPoints && round < 2; round += 1) {
    tolerance *= 4;
    points = simplifyPath(points, tolerance);
  }
  if (points.length > maxPoints) points = decimate(points, maxPoints);
  return points.map((p) => [p.x, p.y]);
}

/**
 * The drawing a drag makes with a shape tool, from where it started to where it is now.
 * `null` while it is too small to be meant: a tap is not a shape. A circle is dragged out
 * from its centre.
 */
export function shapeFromDrag(
  tool: Exclude<ShapeTool, "stroke">,
  start: Point,
  end: Point,
  scale: number,
): DrawingData | null {
  const minimum = MIN_SHAPE_SCREEN_PIXELS / (scale > 0 ? scale : 1);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  if (Math.hypot(dx, dy) < minimum) return null;
  switch (tool) {
    case "line":
    case "arrow": {
      const from: [number, number] = [tidy(start.x), tidy(start.y)];
      const to: [number, number] = [tidy(end.x), tidy(end.y)];
      return from[0] === to[0] && from[1] === to[1]
        ? null
        : { kind: tool, from, to };
    }
    case "rectangle": {
      const width = tidy(Math.abs(dx));
      const height = tidy(Math.abs(dy));
      if (width <= 0 || height <= 0) return null;
      return {
        kind: "rectangle",
        x: tidy(Math.min(start.x, end.x)),
        y: tidy(Math.min(start.y, end.y)),
        width,
        height,
      };
    }
    case "circle": {
      const radius = tidy(Math.hypot(dx, dy));
      if (radius <= 0) return null;
      return { kind: "circle", x: tidy(start.x), y: tidy(start.y), radius };
    }
  }
}

/** The drawing that a drag with this tool shows, or `null` (a freehand stroke is built apart). */
export function previewShape(
  tool: ShapeTool,
  start: Point,
  end: Point,
): DrawingData | null {
  switch (tool) {
    case "stroke":
      return null;
    case "line":
    case "arrow":
      return { kind: tool, from: [start.x, start.y], to: [end.x, end.y] };
    case "rectangle":
      return {
        kind: "rectangle",
        x: Math.min(start.x, end.x),
        y: Math.min(start.y, end.y),
        width: Math.abs(end.x - start.x),
        height: Math.abs(end.y - start.y),
      };
    case "circle":
      return {
        kind: "circle",
        x: start.x,
        y: start.y,
        radius: Math.hypot(end.x - start.x, end.y - start.y),
      };
  }
}

// ---------------------------------------------------------------------------
// Which drawing is under the pointer (eraser and selection)
// ---------------------------------------------------------------------------

interface Distance {
  /** Distance to the line that is drawn, ignoring its width. */
  edge: number;
  /** The point is inside a closed shape. */
  inside: boolean;
}

function measure(data: DrawingData, p: Point, thickness: number): Distance {
  switch (data.kind) {
    // A picture: anywhere on it is on it.
    case "gif": {
      const dx = Math.max(data.x - p.x, 0, p.x - (data.x + data.width));
      const dy = Math.max(data.y - p.y, 0, p.y - (data.y + data.height));
      return { edge: Math.hypot(dx, dy), inside: dx === 0 && dy === 0 };
    }
    case "stroke": {
      let edge = Infinity;
      const { points } = data;
      for (let i = 0; i < points.length - 1; i += 1) {
        const a = points[i]!;
        const b = points[i + 1]!;
        edge = Math.min(
          edge,
          distanceToSegment(p, { x: a[0], y: a[1] }, { x: b[0], y: b[1] }),
        );
      }
      return { edge, inside: false };
    }
    case "line":
      return {
        edge: distanceToSegment(
          p,
          { x: data.from[0], y: data.from[1] },
          { x: data.to[0], y: data.to[1] },
        ),
        inside: false,
      };
    case "arrow": {
      const from = { x: data.from[0], y: data.from[1] };
      const to = { x: data.to[0], y: data.to[1] };
      const [left, right] = arrowBarbs(from, to, thickness);
      return {
        edge: Math.min(
          distanceToSegment(p, from, to),
          distanceToSegment(p, left, to),
          distanceToSegment(p, right, to),
        ),
        inside: false,
      };
    }
    case "rectangle": {
      const right = data.x + data.width;
      const bottom = data.y + data.height;
      const corners: Point[] = [
        { x: data.x, y: data.y },
        { x: right, y: data.y },
        { x: right, y: bottom },
        { x: data.x, y: bottom },
      ];
      let edge = Infinity;
      for (let i = 0; i < 4; i += 1) {
        edge = Math.min(
          edge,
          distanceToSegment(p, corners[i]!, corners[(i + 1) % 4]!),
        );
      }
      return {
        edge,
        inside: p.x >= data.x && p.x <= right && p.y >= data.y && p.y <= bottom,
      };
    }
    case "circle": {
      const d = Math.hypot(p.x - data.x, p.y - data.y);
      return { edge: Math.abs(d - data.radius), inside: d <= data.radius };
    }
  }
}

export interface HitOptions {
  /**
   * Whether the inside of a rectangle or a circle counts. It does for a tap, as a second
   * choice after anything whose line is under the pointer; a sweep of the eraser leaves it
   * out, or crossing a big shape would delete it.
   */
  interior?: boolean;
  /** Ids to leave out (drawings the server has not named yet, or ones just erased). */
  skip?: (drawing: BoardDrawing) => boolean;
}

/**
 * The drawing the pointer is on. A stroke or a line is hit within `tolerance` map units of its
 * line (and half its width); a rectangle or a circle, near its border or, as a second choice,
 * anywhere inside it. Of several, the nearest to the pointer; on a tie, the one drawn last.
 */
export function hitDrawing<T extends BoardDrawing>(
  drawings: readonly T[],
  point: Point,
  tolerance: number,
  options: HitOptions = {},
): T | undefined {
  const { interior = true, skip } = options;
  let best: T | undefined;
  let bestEdge = Infinity;
  let inner: T | undefined;
  for (let i = drawings.length - 1; i >= 0; i -= 1) {
    const drawing = drawings[i]!;
    if (skip?.(drawing)) continue;
    const { edge, inside } = measure(drawing.data, point, drawing.thickness);
    const reach = edge - drawing.thickness / 2;
    if (reach <= tolerance) {
      if (edge < bestEdge) {
        best = drawing;
        bestEdge = edge;
      }
    } else if (interior && inside && !inner) {
      inner = drawing;
    }
  }
  return best ?? inner;
}

/** What a drawing is called in lists, by its kind. */
export const drawingKind = (drawing: Pick<BoardDrawing, "data">) =>
  drawing.data.kind;
