/** Hand editing of a town: the game master pushes a part of it and everything there follows. */
import type { Point } from "../geometry";
import type { Town } from "./generate";
import { distance, mix } from "./polygon";

export interface Warp {
  x: number;
  y: number;
  dx: number;
  dy: number;
  radius: number;
}

export function warpPoint(point: Point, warps: Warp[]): Point {
  let [x, y] = point;
  for (const warp of warps) {
    const away = Math.hypot(x - warp.x, y - warp.y) / warp.radius;
    if (away >= 1) continue;
    const pull = (1 - away * away) ** 2;
    x += warp.dx * pull;
    y += warp.dy * pull;
  }
  return [x, y];
}

/** Adds points to long sides, so that they bend instead of staying straight. */
function refine(line: Point[], closed: boolean): Point[] {
  const result: Point[] = [];
  const sides = closed ? line.length : line.length - 1;
  for (let i = 0; i < sides; i++) {
    const a = line[i]!;
    const b = line[(i + 1) % line.length]!;
    const parts = Math.max(1, Math.ceil(distance(a, b) / 18));
    for (let n = 0; n < parts; n++) result.push(mix(a, b, n / parts));
  }
  if (!closed && line.length) result.push(line.at(-1)!);
  return result;
}

export function warpTown(town: Town, warps: Warp[]): Town {
  if (!warps.length) return town;
  const point = (p: Point) => warpPoint(p, warps);
  const line = (l: Point[]) => refine(l, false).map(point);
  const area = (l: Point[]) => refine(l, true).map(point);
  const spot = <T extends { x: number; y: number }>(item: T): T => {
    const [x, y] = point([item.x, item.y]);
    return { ...item, x, y };
  };
  return {
    ...town,
    sea: town.sea && area(town.sea),
    river: town.river && {
      ...town.river,
      points: line(town.river.points),
    },
    fields: town.fields.map((f) => ({ ...f, shape: area(f.shape) })),
    greens: town.greens.map(area),
    plaza: town.plaza && area(town.plaza),
    fountain: town.fountain && point(town.fountain),
    roads: town.roads.map(line),
    streets: town.streets.map(line),
    bridges: town.bridges.map((b) => ({ ...b, a: point(b.a), b: point(b.b) })),
    piers: town.piers.map(line),
    buildings: town.buildings.map((b) => ({ ...b, shape: b.shape.map(point) })),
    temple: town.temple && town.temple.map(point),
    keep: town.keep && town.keep.map(point),
    walls: town.walls.map(line),
    towers: town.towers.map(point),
    gates: town.gates.map(spot),
    trees: town.trees.map(spot),
    districts: town.districts.map(spot),
  };
}
