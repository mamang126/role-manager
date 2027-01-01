import { chaikin, contour, MinHeap, type Point } from "./geometry";
import { createNamer } from "./names";
import { createNoise, createRng, type Rng } from "./random";

export const WIDTH = 1600;
export const HEIGHT = 1100;
const CELL = 4;
// One extra ring of water around the map keeps every coastline closed.
const NX = WIDTH / CELL + 3;
const NY = HEIGHT / CELL + 3;
const SIZE = NX * NY;

export const TERRAINS = ["island", "coast", "inland"] as const;
export type Terrain = (typeof TERRAINS)[number];
/** None, few, normal or many. */
export type Amount = 0 | 1 | 2 | 3;

export const LIMITS = { cities: 6, villages: 12, landmarks: 6 } as const;

export interface RealmOptions {
  seed: number;
  terrain: Terrain;
  cities: number;
  villages: number;
  landmarks: number;
  forests: Amount;
  mountains: Amount;
  rivers: Amount;
  roads: boolean;
}

export const DEFAULT_OPTIONS: Omit<RealmOptions, "seed"> = {
  terrain: "island",
  cities: 3,
  villages: 6,
  landmarks: 3,
  forests: 2,
  mountains: 2,
  rivers: 2,
  roads: true,
};

/** The words written on the map, around a made-up name; they come from the translations. */
export type RealmWords = Record<
  | "realm"
  | "sea"
  | "lake"
  | "forest"
  | "mountains"
  | "port"
  | "riverside"
  | "villa"
  | "ruins"
  | "tower"
  | "cave",
  (name: string) => string
>;
export type SiteKind =
  "capital" | "city" | "village" | "tower" | "ruins" | "cave";
export interface Site {
  kind: SiteKind;
  name: string;
  x: number;
  y: number;
  /** By the sea or by a river: the town made from it is too. */
  coast: boolean;
  river: boolean;
}
export interface Glyph {
  kind: "mountain" | "hill" | "pine" | "tree" | "grass";
  x: number;
  y: number;
  size: number;
  tilt: number;
}
export interface River {
  points: Point[];
  widths: number[];
}
export interface RegionLabel {
  text: string;
  x: number;
  y: number;
  angle: number;
  kind: "sea" | "lake" | "forest" | "mountains";
}

export interface Realm {
  seed: number;
  name: string;
  coast: Point[][];
  ripples: Point[][][];
  rivers: River[];
  roads: Point[][];
  forests: Point[][];
  highlands: Point[][];
  glyphs: Glyph[];
  sites: Site[];
  labels: RegionLabel[];
}

const gx = (i: number) => (i - 1) * CELL;
const idx = (x: number, y: number) =>
  Math.max(0, Math.min(NY - 1, Math.round(y / CELL) + 1)) * NX +
  Math.max(0, Math.min(NX - 1, Math.round(x / CELL) + 1));
const inner = (c: number) => {
  const i = c % NX;
  const j = (c / NX) | 0;
  return i > 0 && j > 0 && i < NX - 1 && j < NY - 1;
};
const NEIGHBOURS = [-NX - 1, -NX, -NX + 1, -1, 1, NX - 1, NX, NX + 1];
const toWorld = (lines: Point[][]) =>
  lines.map((l) =>
    chaikin(
      l.map(([i, j]) => [gx(i), gx(j)] as Point),
      2,
    ),
  );

/** Distance in cells from every cell to the nearest cell where `source` is true. */
function distanceFrom(source: (c: number) => boolean): Float32Array {
  const d = new Float32Array(SIZE).fill(1e6);
  for (let c = 0; c < SIZE; c++) if (source(c)) d[c] = 0;
  const relax = (c: number, i: number, j: number, di: number, dj: number) => {
    const a = i + di;
    const b = j + dj;
    if (a < 0 || b < 0 || a >= NX || b >= NY) return;
    const v = d[b * NX + a]! + (di && dj ? 1.414 : 1);
    if (v < d[c]!) d[c] = v;
  };
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const c = j * NX + i;
      relax(c, i, j, -1, 0);
      relax(c, i, j, 0, -1);
      relax(c, i, j, -1, -1);
      relax(c, i, j, 1, -1);
    }
  for (let j = NY - 1; j >= 0; j--)
    for (let i = NX - 1; i >= 0; i--) {
      const c = j * NX + i;
      relax(c, i, j, 1, 0);
      relax(c, i, j, 0, 1);
      relax(c, i, j, 1, 1);
      relax(c, i, j, -1, 1);
    }
  return d;
}

function components(member: (c: number) => boolean): number[][] {
  const seen = new Uint8Array(SIZE);
  const groups: number[][] = [];
  for (let start = 0; start < SIZE; start++) {
    if (seen[start] || !member(start)) continue;
    const group = [start];
    seen[start] = 1;
    for (let n = 0; n < group.length; n++) {
      const c = group[n]!;
      for (const step of [-NX, -1, 1, NX]) {
        const next = c + step;
        if (
          next < 0 ||
          next >= SIZE ||
          seen[next] ||
          Math.abs((next % NX) - (c % NX)) > 1 ||
          !member(next)
        )
          continue;
        seen[next] = 1;
        group.push(next);
      }
    }
    groups.push(group);
  }
  return groups.sort((a, b) => b.length - a.length);
}

function elevationField(terrain: Terrain, rng: Rng) {
  const noise = createNoise(rng);
  const raw = new Float32Array(SIZE);
  const angle = rng() * Math.PI * 2;
  const landShare = { island: 0.4, coast: 0.62, inland: 0.93 }[terrain];
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const x = gx(i);
      const y = gx(j);
      const wx = x + 110 * noise(x / 260 + 9, y / 260, 3);
      const wy = y + 110 * noise(x / 260, y / 260 + 9, 3);
      let h = noise(wx / 430, wy / 430, 6) * 1.25;
      if (terrain === "island") {
        const r = Math.hypot(
          (x - WIDTH / 2) / (WIDTH * 0.47),
          (y - HEIGHT / 2) / (HEIGHT * 0.47),
        );
        h += 0.55 - r * r * 1.05 - Math.max(0, r - 0.82) * 4;
      } else if (terrain === "coast") {
        h -=
          (((x - WIDTH / 2) * Math.cos(angle)) / (WIDTH / 2) +
            ((y - HEIGHT / 2) * Math.sin(angle)) / (HEIGHT / 2)) *
          0.85;
      }
      raw[j * NX + i] = h;
    }
  const sorted = Float32Array.from(raw).sort();
  const seaLevel = sorted[Math.floor((1 - landShare) * (SIZE - 1))]!;
  const e = new Float32Array(SIZE);
  for (let c = 0; c < SIZE; c++) e[c] = inner(c) ? raw[c]! - seaLevel : -0.2;

  for (const group of components((c) => e[c]! > 0))
    if (group.length < 40) for (const c of group) e[c] = -0.02;
  for (const group of components((c) => e[c]! <= 0))
    if (group.length < 90) for (const c of group) e[c] = 0.02;
  return { e, noise };
}

/** A separate stream of chance for each stage, so changing one option does not reshuffle the rest. */
const stream = (seed: number, stage: number) =>
  createRng(Math.imul(seed ^ Math.imul(stage, 0x9e3779b1), 0x85ebca6b));

export function generateRealm(options: RealmOptions, words: RealmWords): Realm {
  const { seed, terrain } = options;
  const name = createNamer();
  const { e, noise } = elevationField(terrain, stream(seed, 1));
  const land = (c: number) => e[c]! > 0;
  const seaDistance = distanceFrom((c) => !land(c));
  const landDistance = distanceFrom(land);

  // Mountain ranges: random walks over dry land.
  const ranges: Point[][] = [];
  const rangeRng = stream(seed, 2);
  const wanted = [0, 2, terrain === "inland" ? 4 : 3, 7][options.mountains]!;
  const apart = options.mountains === 3 ? 190 : 260;
  for (let attempt = 0; attempt < 600 && ranges.length < wanted; attempt++) {
    let x = 100 + rangeRng() * (WIDTH - 200);
    let y = 100 + rangeRng() * (HEIGHT - 200);
    if (seaDistance[idx(x, y)]! < 14) continue;
    if (
      ranges.some((r) => r.some(([a, b]) => Math.hypot(a - x, b - y) < apart))
    )
      continue;
    let heading = rangeRng() * Math.PI * 2;
    const range: Point[] = [[x, y]];
    const steps = 6 + Math.floor(rangeRng() * 9);
    for (let s = 0; s < steps; s++) {
      heading += (rangeRng() - 0.5) * 0.9;
      x += Math.cos(heading) * 34;
      y += Math.sin(heading) * 34;
      if (
        x < 40 ||
        y < 40 ||
        x > WIDTH - 40 ||
        y > HEIGHT - 40 ||
        seaDistance[idx(x, y)]! < 6
      )
        break;
      range.push([x, y]);
    }
    if (range.length >= 4) ranges.push(range);
  }

  const mount = new Float32Array(SIZE);
  for (let c = 0; c < SIZE; c++) {
    if (!land(c) || ranges.length === 0) continue;
    const x = gx(c % NX);
    const y = gx((c / NX) | 0);
    let best = 1e9;
    for (const range of ranges)
      for (let s = 0; s < range.length - 1; s++) {
        const [ax, ay] = range[s]!;
        const [bx, by] = range[s + 1]!;
        const t = Math.max(
          0,
          Math.min(
            1,
            ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) /
              ((bx - ax) ** 2 + (by - ay) ** 2),
          ),
        );
        best = Math.min(
          best,
          Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)),
        );
      }
    mount[c] = Math.max(
      0,
      Math.min(
        1,
        Math.exp(-((best / 54) ** 2)) + noise(x / 70, y / 70, 3) * 0.3 - 0.04,
      ),
    );
  }

  // Drainage: flood inwards from the water, so every land cell has a way out.
  const height = new Float32Array(SIZE);
  for (let c = 0; c < SIZE; c++) {
    const x = gx(c % NX);
    const y = gx((c / NX) | 0);
    height[c] =
      Math.max(0, e[c]!) * 0.5 +
      mount[c]! * 0.7 +
      noise(x / 75 + 40, y / 75, 4) * 0.34;
  }
  const down = new Int32Array(SIZE).fill(-1);
  const seen = new Uint8Array(SIZE);
  const filled = new Float32Array(SIZE);
  const heap = new MinHeap();
  const order: number[] = [];
  for (let c = 0; c < SIZE; c++) {
    if (!land(c)) seen[c] = 1;
    const i = c % NX;
    const j = (c / NX) | 0;
    const border = i === 1 || j === 1 || i === NX - 2 || j === NY - 2;
    if (inner(c) && (land(c) ? border : NEIGHBOURS.some((n) => land(c + n)))) {
      seen[c] = 1;
      filled[c] = height[c]!;
      heap.push(filled[c]!, c);
    }
  }
  while (heap.size) {
    const c = heap.pop();
    order.push(c);
    for (const step of NEIGHBOURS) {
      const n = c + step;
      if (n < 0 || n >= SIZE || seen[n]) continue;
      seen[n] = 1;
      down[n] = c;
      filled[n] = Math.max(height[n]!, filled[c]! + 1e-5);
      heap.push(filled[n]!, n);
    }
  }
  const flow = new Float32Array(SIZE);
  for (let n = order.length - 1; n >= 0; n--) {
    const c = order[n]!;
    flow[c]! += 1 + mount[c]! * 7;
    if (down[c]! >= 0) flow[down[c]!]! += flow[c]!;
  }

  const RIVER = [Infinity, 1800, 700, 300][options.rivers]!;
  const isRiver = (c: number) => land(c) && flow[c]! > RIVER;
  const fed = new Uint8Array(SIZE);
  for (let c = 0; c < SIZE; c++)
    if (isRiver(c) && down[c]! >= 0) fed[down[c]!] = 1;
  const courses: number[][] = [];
  for (let c = 0; c < SIZE; c++) {
    if (!isRiver(c) || fed[c]) continue;
    const course: number[] = [];
    for (let n = c; n >= 0; n = down[n]!) {
      course.push(n);
      if (!land(n)) break;
    }
    courses.push(course);
  }
  courses.sort((a, b) => b.length - a.length);
  const drawn = new Uint8Array(SIZE);
  const rivers: River[] = [];
  for (const course of courses) {
    const stop = course.findIndex((c) => drawn[c]);
    const part = stop < 0 ? course : course.slice(0, stop + 1);
    if (part.length < (options.rivers === 3 ? 18 : 26)) continue;
    for (const c of part) drawn[c] = 1;
    const keep = part.filter((_, n) => n % 3 === 0 || n === part.length - 1);
    const points = chaikin(
      keep.map((c) => [gx(c % NX), gx((c / NX) | 0)] as Point),
      3,
    );
    const widths = points.map((_, n) => {
      const c =
        keep[
          Math.min(
            keep.length - 1,
            Math.floor((n / points.length) * keep.length),
          )
        ]!;
      return (
        Math.min(6.5, 0.6 + Math.sqrt(Math.min(flow[c]!, 9000)) / 17) *
        Math.min(1, 0.3 + n / 60)
      );
    });
    rivers.push({ points, widths });
  }
  const nearWater = distanceFrom((c) => drawn[c] === 1);

  const moisture = new Float32Array(SIZE);
  const dryness = [Infinity, 0.24, 0.14, 0.01][options.forests]!;
  for (let c = 0; c < SIZE; c++) {
    const x = gx(c % NX);
    const y = gx((c / NX) | 0);
    const open = land(c) && mount[c]! < 0.3 && seaDistance[c]! > 3;
    moisture[c] = open
      ? noise(x / 210 + 80, y / 210 + 80, 4) +
        (nearWater[c]! < 8 ? 0.05 : 0) -
        dryness
      : -0.5;
  }
  const forest = (c: number) => moisture[c]! > 0;

  // Settlements and places of interest.
  const townRng = stream(seed, 3);
  // The title plate and the compass rose keep their corners.
  const covered = (x: number, y: number) =>
    (x < 620 && y < 180) || (x > WIDTH - 240 && y > HEIGHT - 240);
  const candidates: {
    x: number;
    y: number;
    score: number;
    coast: boolean;
    river: boolean;
  }[] = [];
  for (let y = 80; y < HEIGHT - 80; y += 16)
    for (let x = 100; x < WIDTH - 100; x += 16) {
      const c = idx(x, y);
      if (
        covered(x, y) ||
        !land(c) ||
        mount[c]! > 0.22 ||
        seaDistance[c]! < 3 ||
        nearWater[c]! < 1.5
      )
        continue;
      const river = nearWater[c]! < 5;
      const coast = seaDistance[c]! < 8;
      candidates.push({
        x,
        y,
        coast,
        river,
        score:
          townRng() * 0.8 +
          (river ? 0.9 : 0) +
          (coast ? 0.6 : 0) -
          mount[c]! * 3,
      });
    }
  candidates.sort((a, b) => b.score - a.score);
  const sites: Site[] = [];
  const free = (x: number, y: number, gap: number) =>
    sites.every((s) => Math.hypot(s.x - x, s.y - y) > gap);
  const settle = (
    kind: SiteKind,
    stage: number,
    count: number,
    gap: number,
  ) => {
    const rng = stream(seed, stage);
    for (const spot of candidates) {
      if (count === 0) break;
      if (!free(spot.x, spot.y, gap)) continue;
      const base = name(rng);
      const style = kind === "capital" ? 1 : rng();
      const label =
        spot.coast && style < 0.25
          ? words.port(base)
          : spot.river && style < 0.4
            ? words.riverside(base)
            : style < 0.5 && kind === "village"
              ? words.villa(base)
              : base;
      sites.push({
        kind,
        name: label,
        x: spot.x,
        y: spot.y,
        coast: spot.coast,
        river: spot.river,
      });
      count--;
    }
  };
  settle("capital", 4, 1, 0);
  settle("city", 5, options.cities, 230);
  settle("village", 6, options.villages, 120);

  const landmarkRng = stream(seed, 7);
  const landmark = (kind: "ruins" | "tower" | "cave") => {
    const suits = {
      ruins: (m: number) => m < 0.2,
      tower: (m: number) => m < 0.35,
      cave: (m: number) => m > 0.3 && m < 0.6,
    }[kind];
    for (let attempt = 0; attempt < 600; attempt++) {
      const x = 110 + landmarkRng() * (WIDTH - 220);
      const y = 100 + landmarkRng() * (HEIGHT - 200);
      const c = idx(x, y);
      if (
        covered(x, y) ||
        !land(c) ||
        seaDistance[c]! < 3 ||
        nearWater[c]! < 3 ||
        !suits(mount[c]!) ||
        !free(x, y, 100)
      )
        continue;
      sites.push({
        kind,
        name: words[kind](name(landmarkRng)),
        x,
        y,
        coast: false,
        river: false,
      });
      return true;
    }
    return false;
  };
  const kinds = ["ruins", "tower", "cave"] as const;
  // Without mountains there is no cave: ruins take its place.
  for (let n = 0; n < options.landmarks; n++)
    if (!landmark(kinds[n % 3]!)) landmark("ruins");

  // Roads: cheapest path over a coarser grid, reusing roads already built.
  const roads: Point[][] = [];
  const road = new Uint8Array(SIZE);
  const island = new Int32Array(SIZE).fill(-1);
  components(land).forEach((group, n) => {
    for (const c of group) island[c] = n;
  });
  const route = (from: Site, to: Site) => {
    const start = idx(Math.round(from.x / 8) * 8, Math.round(from.y / 8) * 8);
    const goal = idx(Math.round(to.x / 8) * 8, Math.round(to.y / 8) * 8);
    const cost = new Map<number, number>([[start, 0]]);
    const came = new Map<number, number>();
    const open = new MinHeap();
    open.push(0, start);
    while (open.size) {
      const c = open.pop();
      if (c === goal) break;
      for (const [di, dj] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ] as const) {
        const n = c + di * 2 + dj * 2 * NX;
        if (n < 0 || n >= SIZE || !land(n)) continue;
        const length = di && dj ? 1.414 : 1;
        let step =
          1 +
          mount[n]! * 14 +
          Math.abs(height[n]! - height[c]!) * 18 +
          (drawn[n] ? 4 : 0) +
          (forest(n) ? 0.6 : 0);
        if (road[n]) step = 0.35;
        const next = cost.get(c)! + step * length;
        if (next < (cost.get(n) ?? Infinity)) {
          cost.set(n, next);
          came.set(n, c);
          open.push(
            next +
              Math.hypot(
                (n % NX) - (goal % NX),
                ((n / NX) | 0) - ((goal / NX) | 0),
              ) *
                0.2,
            n,
          );
        }
      }
    }
    if (!came.has(goal)) return false;
    let run: number[] = [];
    const flush = () => {
      if (run.length > 1)
        roads.push(
          chaikin(
            run.map((c) => [gx(c % NX), gx((c / NX) | 0)] as Point),
            3,
          ),
        );
      run = [];
    };
    for (let c: number | undefined = goal; c !== undefined; c = came.get(c)) {
      const known = road[c] === 1;
      run.push(c);
      if (known && road[came.get(c) ?? c]) flush();
      road[c] = 1;
    }
    flush();
    return true;
  };
  const towns = sites.filter(
    (s) => s.kind === "capital" || s.kind === "city" || s.kind === "village",
  );
  if (options.roads) {
    const linked = towns.slice(0, 1);
    for (const town of towns.slice(1)) {
      const near = linked
        .filter(
          (other) =>
            island[idx(other.x, other.y)] === island[idx(town.x, town.y)],
        )
        .sort(
          (a, b) =>
            Math.hypot(a.x - town.x, a.y - town.y) -
            Math.hypot(b.x - town.x, b.y - town.y),
        );
      near.slice(0, 3).some((other) => route(town, other));
      linked.push(town);
    }
  }
  const nearRoad = distanceFrom((c) => road[c] === 1);

  // Symbols drawn on top of the terrain.
  const glyphs: Glyph[] = [];
  const rng = stream(seed, 8);
  const scatter = (
    spacing: number,
    place: (x: number, y: number, c: number) => void,
  ) => {
    for (let row = 0, y = spacing / 2; y < HEIGHT; y += spacing * 0.82, row++)
      for (let x = (row % 2) * (spacing / 2); x < WIDTH; x += spacing) {
        const px = x + (rng() - 0.5) * spacing * 0.6;
        const py = y + (rng() - 0.5) * spacing * 0.5;
        const c = idx(px, py);
        if (
          land(c) &&
          sites.every((s) => Math.hypot(s.x - px, s.y - 8 - py) > 30)
        )
          place(px, py, c);
      }
  };
  scatter(38, (x, y, c) => {
    if (
      mount[c]! > 0.5 &&
      seaDistance[c]! > 5 &&
      nearWater[c]! > 2.5 &&
      nearRoad[c]! > 2
    )
      glyphs.push({
        kind: "mountain",
        x,
        y,
        size: 9 + mount[c]! * 16 + rng() * 14,
        tilt: rng() - 0.5,
      });
  });
  scatter(27, (x, y, c) => {
    if (
      mount[c]! > 0.22 &&
      mount[c]! <= 0.5 &&
      seaDistance[c]! > 4 &&
      nearWater[c]! > 2.5 &&
      nearRoad[c]! > 2 &&
      rng() < 0.7
    )
      glyphs.push({
        kind: "hill",
        x,
        y,
        size: 9 + rng() * 6,
        tilt: rng() - 0.5,
      });
  });
  const pines = createNoise(rng);
  scatter(13, (x, y, c) => {
    if (forest(c) && nearWater[c]! > 1.8 && nearRoad[c]! > 1.8)
      glyphs.push({
        kind: pines(x / 260, y / 260) > 0 ? "pine" : "tree",
        x,
        y,
        size: 6.5 + rng() * 3,
        tilt: rng() - 0.5,
      });
  });
  scatter(46, (x, y, c) => {
    if (
      !forest(c) &&
      mount[c]! < 0.15 &&
      seaDistance[c]! > 4 &&
      nearWater[c]! > 3 &&
      nearRoad[c]! > 3 &&
      rng() < 0.35
    )
      glyphs.push({
        kind: "grass",
        x,
        y,
        size: 4 + rng() * 3,
        tilt: rng() - 0.5,
      });
  });
  glyphs.sort((a, b) => a.y - b.y);

  const labels: RegionLabel[] = [];
  const labelRng = stream(seed, 9);
  let deepest = -1;
  for (let c = 0; c < SIZE; c++) {
    const x = gx(c % NX);
    const y = gx((c / NX) | 0);
    if (x < 180 || x > WIDTH - 180 || y < 90 || y > HEIGHT - 90 || land(c))
      continue;
    if ((x < 620 && y < 190) || (x > WIDTH - 260 && y > HEIGHT - 260)) continue;
    if (deepest < 0 || landDistance[c]! > landDistance[deepest]!) deepest = c;
  }
  if (deepest >= 0 && landDistance[deepest]! > 14) {
    const kind = terrain === "inland" ? "lake" : "sea";
    labels.push({
      kind,
      text: words[kind](name(labelRng)),
      x: gx(deepest % NX),
      y: gx((deepest / NX) | 0),
      angle: 0,
    });
  }
  const wood = components(forest)[0];
  if (wood && wood.length > 500) {
    const x = wood.reduce((sum, c) => sum + gx(c % NX), 0) / wood.length;
    const y = wood.reduce((sum, c) => sum + gx((c / NX) | 0), 0) / wood.length;
    labels.push({
      kind: "forest",
      text: words.forest(name(labelRng)),
      x,
      y,
      angle: 0,
    });
  }
  const longest = [...ranges].sort((a, b) => b.length - a.length)[0];
  if (longest) {
    const [ax, ay] = longest[0]!;
    const [bx, by] = longest[longest.length - 1]!;
    let angle = Math.atan2(by - ay, bx - ax);
    if (angle > Math.PI / 2) angle -= Math.PI;
    if (angle < -Math.PI / 2) angle += Math.PI;
    const [x, y] = longest[Math.floor(longest.length / 2)]!;
    labels.push({
      kind: "mountains",
      text: words.mountains(name(labelRng)),
      x,
      y: y + 34,
      angle: angle * 0.6,
    });
  }

  return {
    seed,
    name: words.realm(name(stream(seed, 10))),
    coast: toWorld(contour(e, NX, NY, 0)),
    ripples: [2.2, 5, 9].map((level) =>
      toWorld(contour(landDistance, NX, NY, level)),
    ),
    rivers,
    roads,
    forests: toWorld(contour(moisture, NX, NY, 0)),
    highlands: toWorld(contour(mount, NX, NY, 0.35)),
    glyphs,
    sites,
    labels,
  };
}
