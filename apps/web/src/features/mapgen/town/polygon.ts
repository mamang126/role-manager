import type { Point } from "../geometry";

export const distance = (a: Point, b: Point) =>
  Math.hypot(a[0] - b[0], a[1] - b[1]);
export const mix = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];

/** Positive or negative according to the direction the corners turn. */
function signedArea(shape: Point[]): number {
  let sum = 0;
  for (let i = 0; i < shape.length; i++) {
    const [ax, ay] = shape[i]!;
    const [bx, by] = shape[(i + 1) % shape.length]!;
    sum += ax * by - bx * ay;
  }
  return sum / 2;
}

export const area = (shape: Point[]) => Math.abs(signedArea(shape));

export const perimeter = (shape: Point[]) =>
  shape.reduce(
    (sum, p, i) => sum + distance(p, shape[(i + 1) % shape.length]!),
    0,
  );

export function centroid(shape: Point[]): Point {
  let x = 0;
  let y = 0;
  for (const [px, py] of shape) {
    x += px;
    y += py;
  }
  return [x / shape.length, y / shape.length];
}

/** The part of a polygon where `p · (nx, ny) <= limit`. */
export function clip(
  shape: Point[],
  nx: number,
  ny: number,
  limit: number,
): Point[] {
  const result: Point[] = [];
  for (let i = 0; i < shape.length; i++) {
    const a = shape[i]!;
    const b = shape[(i + 1) % shape.length]!;
    const da = a[0] * nx + a[1] * ny - limit;
    const db = b[0] * nx + b[1] * ny - limit;
    if (da <= 0) result.push(a);
    if (da < 0 !== db < 0 && da !== db) result.push(mix(a, b, da / (da - db)));
  }
  return result;
}

/** A line `p · (nx, ny) = limit`, with a unit normal. */
export interface Line {
  nx: number;
  ny: number;
  limit: number;
}

/**
 * The lines of the edges of a convex polygon moved inwards, each by its own distance. The
 * normals point outwards.
 */
export function insetLines(
  shape: Point[],
  by: (edge: number) => number,
): Line[] {
  const turn = signedArea(shape) > 0 ? 1 : -1;
  const lines: Line[] = [];
  for (let i = 0; i < shape.length; i++) {
    const a = shape[i]!;
    const b = shape[(i + 1) % shape.length]!;
    const length = distance(a, b);
    if (length < 1e-6) continue;
    const nx = (turn * (b[1] - a[1])) / length;
    const ny = (-turn * (b[0] - a[0])) / length;
    lines.push({ nx, ny, limit: a[0] * nx + a[1] * ny - by(i) });
  }
  return lines;
}

/** A smaller copy of a convex polygon; empty, or with less than 3 corners, if none fits. */
export function inset(
  shape: Point[],
  by: number | ((edge: number) => number),
): Point[] {
  const amount = typeof by === "number" ? () => by : by;
  return insetLines(shape, amount).reduce(
    (result, line) => clip(result, line.nx, line.ny, line.limit),
    shape,
  );
}

export function inPolygon([x, y]: Point, shape: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [ax, ay] = shape[i]!;
    const [bx, by] = shape[j]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax)
      inside = !inside;
  }
  return inside;
}

function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  const t = length
    ? Math.max(
        0,
        Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length),
      )
    : 0;
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}

export function lineDistance(p: Point, line: Point[]): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++)
    best = Math.min(best, segmentDistance(p, line[i - 1]!, line[i]!));
  return best;
}

/** Where two segments cross, if they do. */
export function crossing(a: Point, b: Point, c: Point, d: Point): Point | null {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  if (!den) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? mix(a, b, t) : null;
}

/** The Voronoi cell of every site, inside the box. All of them are convex. */
export function voronoi(
  sites: Point[],
  [left, top, right, bottom]: [number, number, number, number],
): Point[][] {
  return sites.map((site, i) => {
    let cell: Point[] = [
      [left, top],
      [right, top],
      [right, bottom],
      [left, bottom],
    ];
    const others = sites
      .filter((_, j) => j !== i)
      .map((other) => ({ other, away: distance(site, other) }))
      .sort((a, b) => a.away - b.away);
    for (const { other, away } of others) {
      // Nothing farther than twice the farthest corner can cut the cell.
      if (away / 2 > Math.max(...cell.map((p) => distance(site, p)))) break;
      const nx = other[0] - site[0];
      const ny = other[1] - site[1];
      const limit = ((site[0] + other[0]) * nx + (site[1] + other[1]) * ny) / 2;
      cell = clip(cell, nx, ny, limit);
    }
    return cell;
  });
}
