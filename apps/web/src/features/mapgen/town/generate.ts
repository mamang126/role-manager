/**
 * Makes a village, town or city: the ground is cut into wards (Voronoi cells), the wards
 * nearest to the middle are the town and each one is split again and again into houses.
 * Walls follow the outline of the town and streets run along the sides of the wards.
 * Pure code: the same options always give the same town.
 */
import { chaikin, MinHeap, type Point } from "../geometry";
import { HEIGHT, WIDTH } from "../generate";
import { createNamer } from "../names";
import { createNoise, createRng, pick, type Rng } from "../random";
import {
  area,
  centroid,
  clip,
  crossing,
  distance,
  inPolygon,
  inset,
  insetLines,
  lineDistance,
  mix,
  perimeter,
  voronoi,
  type Line,
} from "./polygon";

export { HEIGHT, WIDTH };

export const SIZES = ["village", "town", "city"] as const;
export type TownSize = (typeof SIZES)[number];

export const FEATURES = [
  "walls",
  "castle",
  "plaza",
  "temple",
  "river",
  "coast",
  "outskirts",
  "fields",
  "greens",
] as const;
export type Feature = (typeof FEATURES)[number];

export type TownOptions = Record<Feature, boolean> & {
  seed: number;
  /** Changes the names and nothing else. */
  nameSeed: number;
  size: TownSize;
};

export const DEFAULT_OPTIONS: Omit<TownOptions, "seed"> = {
  nameSeed: 0,
  size: "town",
  walls: true,
  castle: true,
  plaza: true,
  temple: true,
  river: false,
  coast: false,
  outskirts: true,
  fields: true,
  greens: true,
};

interface Spec {
  wards: number;
  radius: number;
  /** Ground taken by a house, in square units. */
  lot: number;
  gates: number;
  districts: number;
  /** Metres per unit, for the scale bar. */
  metres: number;
  street: number;
  river: number;
  /** Share of the lots that have a house. */
  density: number;
}

const SPECS: Record<TownSize, Spec> = {
  village: {
    wards: 8,
    radius: 230,
    lot: 520,
    gates: 2,
    districts: 0,
    metres: 0.45,
    street: 4,
    river: 24,
    density: 0.72,
  },
  town: {
    wards: 20,
    radius: 340,
    lot: 320,
    gates: 3,
    districts: 3,
    metres: 0.6,
    street: 3.5,
    river: 30,
    density: 0.94,
  },
  city: {
    wards: 40,
    radius: 440,
    lot: 230,
    gates: 4,
    districts: 5,
    metres: 0.75,
    street: 3,
    river: 36,
    density: 0.97,
  },
};

const DISTRICT_POOL = [
  "high",
  "low",
  "old",
  "new",
  "smiths",
  "weavers",
  "tanners",
  "bakers",
  "market",
  "gardens",
  "named",
] as const;
export type DistrictKind =
  | (typeof DISTRICT_POOL)[number]
  | "centre"
  | "temple"
  | "port"
  | "river"
  | "castle";

/** The words of the district names; `{name}` is a made-up one. */
export type TownWords = Record<DistrictKind, (name: string) => string>;

export interface District {
  /** Also identifies the district, so a new name stays on it. */
  kind: DistrictKind;
  name: string;
  x: number;
  y: number;
  angle: number;
}
export interface Building {
  shape: Point[];
  tone: 0 | 1 | 2;
  /** Index in `districts`, or -1. */
  district: number;
}
export interface Bridge {
  a: Point;
  b: Point;
  width: number;
}
export interface Tree {
  x: number;
  y: number;
  r: number;
}
export interface Field {
  shape: Point[];
  angle: number;
}

export interface Town {
  seed: number;
  name: string;
  metres: number;
  sea: Point[] | null;
  river: { points: Point[]; width: number } | null;
  fields: Field[];
  greens: Point[][];
  plaza: Point[] | null;
  fountain: Point | null;
  /** Roads across the countryside. */
  roads: Point[][];
  /** Main streets of the town. */
  streets: Point[][];
  bridges: Bridge[];
  piers: Point[][];
  buildings: Building[];
  temple: Point[] | null;
  keep: Point[] | null;
  walls: Point[][];
  towers: Point[];
  gates: { x: number; y: number; angle: number }[];
  trees: Tree[];
  districts: District[];
}

/** An independent stream of chance for a stage, or for one ward of a stage. */
const stream = (seed: number, stage: number, item = 0) =>
  createRng(
    (Math.imul(seed, 0x9e3779b1) ^
      Math.imul(stage + 1, 0x85ebca6b) ^
      Math.imul(item + 1, 0xc2b2ae35)) >>>
      0,
  );
const STAGE = {
  layout: 1,
  water: 2,
  castle: 3,
  wards: 4,
  roads: 5,
  houses: 6,
  country: 7,
  names: 8,
  outskirts: 9,
};

interface Ward {
  id: number;
  shape: Point[];
  centre: Point;
  /** Vertices shared with the neighbours, one per corner of `shape`. */
  corners: number[];
  wet: boolean;
  chance: number;
}
interface Edge {
  a: number;
  b: number;
  wards: number[];
}

const edgeKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);

/** Numbers the corners that wards share and lists their sides. */
function mesh(shapes: Point[][]) {
  const points: Point[] = [];
  const buckets = new Map<string, number[]>();
  const vertex = (p: Point) => {
    const gx = Math.round(p[0] / 4);
    const gy = Math.round(p[1] / 4);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const id of buckets.get(`${gx + dx},${gy + dy}`) ?? [])
          if (distance(points[id]!, p) < 0.5) return id;
    const id = points.push(p) - 1;
    const key = `${gx},${gy}`;
    buckets.set(key, [...(buckets.get(key) ?? []), id]);
    return id;
  };
  const edges = new Map<string, Edge>();
  const corners = shapes.map((shape, ward) => {
    const ids = shape.map(vertex);
    ids.forEach((a, i) => {
      const b = ids[(i + 1) % ids.length]!;
      if (a === b) return;
      const key = edgeKey(a, b);
      const edge = edges.get(key) ?? { a, b, wards: [] };
      edge.wards.push(ward);
      edges.set(key, edge);
    });
    return ids;
  });
  return { points, corners, edges };
}

/** Cheapest way from a vertex to all others, over the sides that `cost` lets pass. */
function paths(
  from: number,
  points: Point[],
  links: Map<number, Edge[]>,
  cost: (edge: Edge) => number,
) {
  const total = new Map([[from, 0]]);
  const back = new Map<number, number>();
  const queue = new MinHeap();
  const done = new Set<number>();
  queue.push(0, from);
  while (queue.size) {
    const at = queue.pop();
    if (done.has(at)) continue;
    done.add(at);
    for (const edge of links.get(at) ?? []) {
      const next = edge.a === at ? edge.b : edge.a;
      const value =
        total.get(at)! + distance(points[at]!, points[next]!) * cost(edge);
      if (value < (total.get(next) ?? Infinity)) {
        total.set(next, value);
        back.set(next, at);
        queue.push(value, next);
      }
    }
  }
  const to = (end: number) => {
    const line = [end];
    while (back.has(line[0]!)) line.unshift(back.get(line[0]!)!);
    return line;
  };
  return { total, to };
}

/** Takes the corners off a way along the sides of the wards. */
function soften(line: Point[]): Point[] {
  const eased = line.map((p, i): Point => {
    if (i === 0 || i === line.length - 1) return p;
    const a = line[i - 1]!;
    const b = line[i + 1]!;
    return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
  });
  return chaikin(eased, 2);
}

/**
 * Cuts a block in two across its longest side until the pieces are the size of a house.
 * A piece fronts a street if one of its sides lies on a side of the block or on an alley.
 */
function subdivide(
  shape: Point[],
  rng: Rng,
  target: number,
  streets: Line[],
  out: { shape: Point[]; front: boolean }[],
  depth = 0,
) {
  if (shape.length < 3) return;
  const size = area(shape);
  if (size <= target * (0.7 + rng() * 0.9) || depth > 16) {
    const front = streets.some(
      ({ nx, ny, limit }) =>
        shape.filter((p) => Math.abs(p[0] * nx + p[1] * ny - limit) < 0.6)
          .length > 1,
    );
    out.push({ shape, front });
    return;
  }
  let longest = 0;
  let side = 0;
  shape.forEach((p, i) => {
    const length = distance(p, shape[(i + 1) % shape.length]!);
    if (length > longest) {
      longest = length;
      side = i;
    }
  });
  const a = shape[side]!;
  const b = shape[(side + 1) % shape.length]!;
  const [px, py] = mix(a, b, 0.35 + rng() * 0.3);
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]) + (rng() - 0.5) * 0.3;
  const nx = Math.cos(angle);
  const ny = Math.sin(angle);
  const limit = px * nx + py * ny;
  const gap =
    size > target * 9 ? 4.5 : size > target * 4 && rng() < 0.3 ? 2.5 : 0;
  const lines = gap
    ? [
        ...streets,
        { nx, ny, limit: limit - gap / 2 },
        { nx, ny, limit: limit + gap / 2 },
      ]
    : streets;
  subdivide(
    clip(shape, nx, ny, limit - gap / 2),
    rng,
    target,
    lines,
    out,
    depth + 1,
  );
  subdivide(
    clip(shape, -nx, -ny, -(limit + gap / 2)),
    rng,
    target,
    lines,
    out,
    depth + 1,
  );
}

/** A rectangular house on a lot, facing the same way as its longest side. */
function cottage(lot: Point[]): Point[] {
  let longest = 0;
  let angle = 0;
  lot.forEach((a, i) => {
    const b = lot[(i + 1) % lot.length]!;
    if (distance(a, b) > longest) {
      longest = distance(a, b);
      angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
  });
  const side = Math.sqrt(area(lot));
  return rectangle(centroid(lot), angle, side * 1.05, side * 0.72);
}

/** Points spread over a polygon, on a shaken grid. */
function scatter(shape: Point[], rng: Rng, step: number): Point[] {
  const xs = shape.map((p) => p[0]);
  const ys = shape.map((p) => p[1]);
  const result: Point[] = [];
  const right = Math.min(Math.max(...xs), WIDTH);
  const bottom = Math.min(Math.max(...ys), HEIGHT);
  for (let y = Math.max(Math.min(...ys), 0); y < bottom; y += step)
    for (let x = Math.max(Math.min(...xs), 0); x < right; x += step) {
      const p: Point = [x + (rng() - 0.5) * step, y + (rng() - 0.5) * step];
      if (inPolygon(p, shape)) result.push(p);
    }
  return result;
}

const rectangle = (
  [x, y]: Point,
  angle: number,
  length: number,
  width: number,
): Point[] => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [
    [-length, -width],
    [length, -width],
    [length, width],
    [-length, width],
  ].map(([u, v]) => [x + (u! * c - v! * s) / 2, y + (u! * s + v! * c) / 2]);
};

const onMap = ([x, y]: Point, margin = 0) =>
  x > margin && y > margin && x < WIDTH - margin && y < HEIGHT - margin;

export function generateTown(options: TownOptions, words: TownWords): Town {
  const { seed, size } = options;
  const spec = SPECS[size];
  const centre: Point = [WIDTH / 2, HEIGHT / 2];
  const spacing = Math.sqrt((Math.PI * spec.radius ** 2) / spec.wards);

  // Water first: it decides which wards are land. It is placed around the middle of the map,
  // so turning it on or off leaves the wards where they were.
  const water = stream(seed, STAGE.water);
  const toSea = water() * Math.PI * 2;
  const out: Point = [Math.cos(toSea), Math.sin(toSea)];
  const along: Point = [-out[1], out[0]];
  const noise = createNoise(water);
  const shore = (v: number) =>
    spec.radius * 0.72 + noise(v / 260, 0.5, 2) * 55 + noise(v / 75, 3.5) * 12;
  const at = (u: number, v: number): Point => [
    centre[0] + out[0] * u + along[0] * v,
    centre[1] + out[1] * u + along[1] * v,
  ];
  /** How far into dry land a point is; negative in the sea. */
  const dry = (p: Point) => {
    if (!options.coast) return Infinity;
    const x = p[0] - centre[0];
    const y = p[1] - centre[1];
    return shore(x * along[0] + y * along[1]) - (x * out[0] + y * out[1]);
  };
  const sea: Point[] | null = options.coast
    ? [
        ...Array.from({ length: 172 }, (_, i) => {
          const v = -1200 + i * 14;
          return at(shore(v), v);
        }),
        at(2600, 1200),
        at(2600, -1200),
      ]
    : null;

  let river: Town["river"] = null;
  if (options.river) {
    const flow = options.coast ? toSea : water() * Math.PI * 2;
    const offset =
      spec.radius * (0.3 + water() * 0.15) * (water() < 0.5 ? -1 : 1);
    const start = noise(7.3, 9.1, 2);
    const points: Point[] = [];
    for (let u = -1100; u <= 1100; u += 20) {
      const side =
        offset +
        (noise(7.3 + u / 320, 9.1, 2) - start) * spec.radius * 0.45 +
        noise(u / 80, 13.7) * 10;
      const p: Point = [
        centre[0] + Math.cos(flow) * u - Math.sin(flow) * side,
        centre[1] + Math.sin(flow) * u + Math.cos(flow) * side,
      ];
      points.push(p);
      if (dry(p) < -40) break;
    }
    river = { points, width: spec.river };
  }
  const fromRiver = (p: Point) =>
    river ? lineDistance(p, river.points) - river.width / 2 : Infinity;
  const isDry = (p: Point, margin: number) =>
    dry(p) > margin && fromRiver(p) > margin;

  // Wards: a shaken hexagonal grid of sites, one of them in the middle.
  const layout = stream(seed, STAGE.layout);
  const sites: Point[] = [];
  const row = spacing * 0.9;
  for (
    let j = -Math.ceil(HEIGHT / 2 / row) - 1;
    j * row < HEIGHT / 2 + row;
    j++
  )
    for (
      let i = -Math.ceil(WIDTH / 2 / spacing) - 1;
      i * spacing < WIDTH / 2 + spacing;
      i++
    )
      sites.push([
        centre[0] +
          (i + (j % 2 ? 0.5 : 0)) * spacing +
          (layout() - 0.5) * spacing * 0.7,
        centre[1] + j * row + (layout() - 0.5) * spacing * 0.7,
      ]);
  // The box holds every site: a site outside it would be left without a cell.
  const shapes = voronoi(sites, [-500, -500, WIDTH + 500, HEIGHT + 500]);
  const { points, corners, edges } = mesh(shapes);
  const wards: Ward[] = shapes.map((shape, id) => {
    const middle = centroid(shape);
    return {
      id,
      shape,
      centre: middle,
      corners: corners[id]!,
      wet: dry(middle) < spacing * 0.2,
      chance: layout(),
    };
  });
  const links = new Map<number, Edge[]>();
  for (const edge of edges.values())
    for (const v of [edge.a, edge.b])
      (links.get(v) ?? links.set(v, []).get(v)!).push(edge);
  const sidesOf = (ward: Ward) =>
    ward.corners.map((a, i) =>
      edges.get(edgeKey(a, ward.corners[(i + 1) % ward.corners.length]!)),
    );
  const neighbours = (ward: Ward) =>
    sidesOf(ward).flatMap((edge) =>
      edge ? edge.wards.filter((w) => w !== ward.id) : [],
    );

  // The town grows from the ward in the middle, taking the nearest free neighbour.
  const fits = (ward: Ward) =>
    !ward.wet && ward.shape.every((p) => onMap(p, 30));
  const score = (ward: Ward) =>
    distance(ward.centre, centre) * (0.85 + ward.chance * 0.3) -
    spacing * 0.3 * neighbours(ward).filter((n) => inner.has(n)).length;
  const start = wards
    .filter(fits)
    .sort(
      (a, b) => distance(a.centre, centre) - distance(b.centre, centre),
    )[0]!;
  const inner = new Set([start.id]);
  const frontier = new Set<number>();
  for (let last = start; inner.size < spec.wards;) {
    for (const id of neighbours(last))
      if (!inner.has(id) && fits(wards[id]!)) frontier.add(id);
    const next = [...frontier].sort(
      (a, b) => score(wards[a]!) - score(wards[b]!),
    )[0];
    if (next === undefined) break;
    frontier.delete(next);
    inner.add(next);
    last = wards[next]!;
  }
  const townWards = [...inner].map((id) => wards[id]!);
  const outline = [...edges.values()].filter(
    (e) => e.wards.filter((w) => inner.has(w)).length === 1,
  );
  // Evens out the zigzags of the outline, so that the walls run straighter.
  const around = new Map<number, number[]>();
  for (const { a, b } of outline) {
    (around.get(a) ?? around.set(a, []).get(a)!).push(b);
    (around.get(b) ?? around.set(b, []).get(b)!).push(a);
  }
  for (let pass = 0; pass < 2; pass++) {
    const moved = [...around]
      .filter(([v, n]) => n.length === 2 && onMap(points[v]!))
      .map(([v, [a, b]]): [number, Point] => [
        v,
        mix(points[v]!, mix(points[a!]!, points[b!]!, 0.5), 0.6),
      ]);
    for (const [v, p] of moved) points[v] = p;
  }
  for (const ward of wards) {
    ward.shape = ward.corners.map((v) => points[v]!);
    ward.centre = centroid(ward.shape);
  }
  const heart = centroid(townWards.map((w) => w.centre));

  // Special wards.
  let castle: Ward | null = null;
  if (options.castle) {
    const rim = townWards.filter(
      (w) =>
        w !== start &&
        neighbours(w).some((n) => !inner.has(n) && !wards[n]!.wet) &&
        isDry(w.centre, spacing * 0.45),
    );
    // Away from the square if the town is big enough for that.
    const apart = rim.filter((w) => !neighbours(start).includes(w.id));
    if (rim.length)
      castle = pick(stream(seed, STAGE.castle), apart.length ? apart : rim);
  }
  const special = stream(seed, STAGE.wards);
  const beside = townWards.filter(
    (w) =>
      w !== castle &&
      neighbours(start).includes(w.id) &&
      isDry(w.centre, spacing * 0.35),
  );
  const templeChoice = beside.length ? pick(special, beside) : null;
  const temple = options.temple ? templeChoice : null;
  const plaza = options.plaza ? start : null;
  const greens = options.greens
    ? townWards
        .filter(
          (w) =>
            w !== start && w !== castle && w !== temple && w !== templeChoice,
        )
        .sort((a, b) => a.chance - b.chance)
        .slice(0, Math.max(1, Math.round(townWards.length / 12)))
    : [];

  // Walls: the outline of the town, open where it meets the sea.
  const facesLand = (e: Edge) =>
    e.wards.length > 1 &&
    e.wards.every((w) => inner.has(w) || !wards[w]!.wet) &&
    dry(points[e.a]!) > 4 &&
    dry(points[e.b]!) > 4;
  const rampart = outline.filter(facesLand);

  // Gates, spread around the town.
  const roadRng = stream(seed, STAGE.roads);
  const castleCorners = new Set(castle?.corners);
  const candidates = [...new Set(rampart.flatMap((e) => [e.a, e.b]))].filter(
    (v) =>
      !castleCorners.has(v) &&
      onMap(points[v]!, 40) &&
      isDry(points[v]!, 14) &&
      links.get(v)!.some((e) => e.wards.every((w) => !inner.has(w))),
  );
  const angleOf = (p: Point) => Math.atan2(p[1] - heart[1], p[0] - heart[0]);
  const turn = (a: number, b: number) =>
    Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const base = roadRng() * Math.PI * 2;
  const gates: number[] = [];
  for (let k = 0; k < spec.gates; k++) {
    const target = base + (k * Math.PI * 2) / spec.gates;
    const best = candidates
      .filter(
        (v) =>
          gates.every((g) => distance(points[g]!, points[v]!) > spacing) &&
          turn(angleOf(points[v]!), target) < Math.PI / spec.gates,
      )
      .sort(
        (a, b) =>
          turn(angleOf(points[a]!), target) - turn(angleOf(points[b]!), target),
      )[0];
    if (best !== undefined) gates.push(best);
  }

  // Ways: from each gate to the square and out to the edge of the map.
  const crosses = (edge: Edge) =>
    river?.points.some(
      (p, i) =>
        i > 0 &&
        crossing(points[edge.a]!, points[edge.b]!, river.points[i - 1]!, p),
    ) ?? false;
  const mainSides = new Set<string>();
  const streets: Point[][] = [];
  const roads: Point[][] = [];
  const exits = [...points.keys()].filter(
    (v) => !onMap(points[v]!) && links.has(v),
  );
  const squareCorners = start.corners;
  for (const gate of gates) {
    const within = paths(gate, points, links, (edge) => {
      const own = edge.wards.filter((w) => inner.has(w));
      if (!own.length) return Infinity;
      if (castle && own.includes(castle.id)) return 8;
      return (own.length > 1 ? 1 : 4) * (crosses(edge) ? 1.5 : 1);
    });
    const target = [...squareCorners].sort(
      (a, b) =>
        (within.total.get(a) ?? Infinity) - (within.total.get(b) ?? Infinity),
    )[0]!;
    if (within.total.has(target)) {
      const way = within.to(target);
      way.slice(1).forEach((v, i) => mainSides.add(edgeKey(way[i]!, v)));
      streets.push(soften(way.map((v) => points[v]!)));
    }

    const outside = paths(gate, points, links, (edge) => {
      if (edge.wards.some((w) => inner.has(w) || wards[w]!.wet))
        return Infinity;
      return crosses(edge) ? 3 : 1;
    });
    const bearing = angleOf(points[gate]!);
    const worth = (v: number) =>
      (outside.total.get(v) ?? Infinity) +
      turn(angleOf(points[v]!), bearing) * 600;
    const exit = [...exits].sort((a, b) => worth(a) - worth(b))[0];
    if (exit !== undefined && outside.total.has(exit))
      roads.push(soften(outside.to(exit).map((v) => points[v]!)));
  }

  const onRoad = (p: Point, margin: number) =>
    streets.some((line) => lineDistance(p, line) < margin) ||
    roads.some((line) => lineDistance(p, line) < margin);

  // Bridges where a way crosses the river, and a few more between the two banks.
  const bridges: Bridge[] = [];
  if (river) {
    const bridge = (a: Point, b: Point, width: number) => {
      for (let i = 1; i < river.points.length; i++) {
        const where = crossing(a, b, river.points[i - 1]!, river.points[i]!);
        if (!where) continue;
        if (bridges.some((o) => distance(mix(o.a, o.b, 0.5), where) < 60))
          continue;
        const length = distance(a, b) || 1;
        const half = river.width / 2 + 9;
        const step: Point = [
          ((b[0] - a[0]) / length) * half,
          ((b[1] - a[1]) / length) * half,
        ];
        bridges.push({
          a: [where[0] - step[0], where[1] - step[1]],
          b: [where[0] + step[0], where[1] + step[1]],
          width,
        });
      }
    };
    for (const line of [...streets, ...roads])
      line.slice(1).forEach((p, i) => bridge(line[i]!, p, 12));
    const extra = [...edges.values()].filter(
      (e) => e.wards.length > 1 && e.wards.every((w) => inner.has(w)),
    );
    let more = size === "village" ? 1 : 3;
    for (const edge of extra) {
      const before = bridges.length;
      if (more > 0) bridge(points[edge.a]!, points[edge.b]!, 8);
      if (bridges.length > before) more--;
    }
  }

  // Temple, shaped like a cross.
  let templeShape: Point[] | null = null;
  let templeSize = 0;
  if (temple) {
    const [a, b] = temple.shape;
    const angle = Math.atan2(b![1] - a![1], b![0] - a![0]);
    const k = spacing * 0.14;
    templeSize = k * 2.2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    templeShape = [
      [-1.8, -0.55],
      [0.2, -0.55],
      [0.2, -1.25],
      [1, -1.25],
      [1, -0.55],
      [1.7, -0.55],
      [1.7, 0.55],
      [1, 0.55],
      [1, 1.25],
      [0.2, 1.25],
      [0.2, 0.55],
      [-1.8, 0.55],
    ].map(([u, v]) => [
      temple.centre[0] + (u! * c - v! * s) * k,
      temple.centre[1] + (u! * s + v! * c) * k,
    ]);
  }

  // Houses.
  const walled = new Set(
    (options.walls ? rampart : []).map((e) => edgeKey(e.a, e.b)),
  );
  const buildings: (Building & { ward: number })[] = [];
  const trees: Tree[] = [];
  const clearOfWays = (shape: Point[]) =>
    shape.every((p) => isDry(p, 4)) &&
    !onRoad(centroid(shape), spec.street + 5);
  for (const ward of townWards) {
    // A village square is a clearing with houses around it, not a whole ward.
    const clearing = ward === plaza && size === "village" ? spacing * 0.3 : 0;
    if ((ward === plaza && !clearing) || ward === castle) continue;
    const rng = stream(seed, STAGE.houses, ward.id);
    const sides = ward.corners.map((a, i) =>
      edgeKey(a, ward.corners[(i + 1) % ward.corners.length]!),
    );
    const widthOf = (i: number) =>
      walled.has(sides[i]!)
        ? 12
        : mainSides.has(sides[i]!)
          ? spec.street + 4
          : spec.street;
    const block = inset(ward.shape, widthOf);
    if (block.length < 3) continue;
    if (greens.includes(ward)) {
      for (const p of scatter(block, rng, 17))
        if (rng() < 0.55 && isDry(p, 8))
          trees.push({ x: p[0], y: p[1], r: 4 + rng() * 4 });
      continue;
    }
    const far = Math.min(1.5, distance(ward.centre, heart) / spec.radius);
    const target = spec.lot * (0.75 + rng() * 0.55) * (1 + far * 0.25);
    const lots: { shape: Point[]; front: boolean }[] = [];
    subdivide(block, rng, target, insetLines(ward.shape, widthOf), lots);
    for (const lot of lots) {
      const yard = !lot.front && rng() < 0.75;
      const empty =
        rng() > spec.density - (size === "village" ? 0 : far * 0.08);
      let house = inset(lot.shape, size === "village" ? 2 : 0.7);
      // Slivers and sharp triangles do not look like houses.
      const fit =
        house.length > 2 &&
        area(house) > target * 0.2 &&
        (4 * Math.PI * area(house)) / perimeter(house) ** 2 >
          (house.length === 3 ? 0.57 : 0.45);
      if (fit && size === "village") house = cottage(house);
      const overTemple =
        distance(centroid(lot.shape), ward.centre) <
        (ward === temple ? templeSize + 8 : clearing);
      if (fit && !yard && !empty && !overTemple && clearOfWays(house))
        buildings.push({
          shape: house,
          tone: Math.floor(rng() * 3) as 0 | 1 | 2,
          district: -1,
          ward: ward.id,
        });
      else if (
        fit &&
        !overTemple &&
        rng() < (size === "village" ? 0.5 : 0.12)
      ) {
        const p = centroid(house);
        if (isDry(p, 7)) trees.push({ x: p[0], y: p[1], r: 3.5 + rng() * 3 });
      }
    }
  }

  // Castle: its own ring of walls around a keep.
  const walls: Point[][] = options.walls
    ? rampart
        .filter((e) => !castle || !e.wards.includes(castle.id))
        .map((e) => [points[e.a]!, points[e.b]!])
    : [];
  const towers: Point[] = [];
  const tower = (p: Point) => {
    if (isDry(p, 0) && towers.every((t) => distance(t, p) > 26)) towers.push(p);
  };
  const gateList: Town["gates"] = [];
  if (options.walls)
    for (const gate of gates) {
      const next = rampart.filter((e) => e.a === gate || e.b === gate)[0]!;
      const other = points[next.a === gate ? next.b : next.a]!;
      const p = points[gate]!;
      const angle = Math.atan2(other[1] - p[1], other[0] - p[0]);
      gateList.push({ x: p[0], y: p[1], angle });
    }
  let keep: Point[] | null = null;
  if (castle) {
    const ring = castle.shape;
    const door = ring
      .map((p, i) => ({
        i,
        mid: mix(p, ring[(i + 1) % ring.length]!, 0.5),
      }))
      .sort((a, b) => distance(a.mid, heart) - distance(b.mid, heart))[0]!;
    ring.forEach((p, i) => walls.push([p, ring[(i + 1) % ring.length]!]));
    ring.forEach(tower);
    gateList.push({
      x: door.mid[0],
      y: door.mid[1],
      angle: Math.atan2(
        ring[(door.i + 1) % ring.length]![1] - ring[door.i]![1],
        ring[(door.i + 1) % ring.length]![0] - ring[door.i]![0],
      ),
    });
    const rng = stream(seed, STAGE.castle, castle.id);
    keep = rectangle(
      castle.centre,
      rng() * Math.PI,
      spacing * 0.44,
      spacing * 0.34,
    );
  }
  if (options.walls) {
    for (const gate of gateList)
      towers.push(
        ...([-1, 1] as const).map((side): Point => [
          gate.x + Math.cos(gate.angle) * side * 12,
          gate.y + Math.sin(gate.angle) * side * 12,
        ]),
      );
    for (const e of rampart) {
      const a = points[e.a]!;
      const b = points[e.b]!;
      tower(a);
      tower(b);
      const parts = Math.floor(distance(a, b) / 75);
      for (let i = 1; i < parts; i++) tower(mix(a, b, i / parts));
    }
  }

  // Houses outside the gates, along the roads.
  if (options.outskirts) {
    const rng = stream(seed, STAGE.outskirts);
    for (const road of roads) {
      let walked = 0;
      for (let i = 1; i < road.length && walked < spacing * 1.5; i++) {
        const a = road[i - 1]!;
        const b = road[i]!;
        const length = distance(a, b);
        for (let d = 0; d < length; d += 19) {
          const p = mix(a, b, d / length);
          const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
          for (const side of [-1, 1]) {
            if (rng() < 0.45 + (walked / spacing) * 0.3) continue;
            const away = 15 + rng() * 9;
            const middle: Point = [
              p[0] - Math.sin(angle) * away * side,
              p[1] + Math.cos(angle) * away * side,
            ];
            const house = rectangle(
              middle,
              angle + (rng() - 0.5) * 0.3,
              11 + rng() * 9,
              9 + rng() * 5,
            );
            if (
              house.every((c) => onMap(c, 8) && isDry(c, 5)) &&
              !townWards.some((w) => inPolygon(middle, w.shape)) &&
              !onRoad(middle, 10) &&
              buildings.every((o) => distance(centroid(o.shape), middle) > 15)
            )
              buildings.push({
                shape: house,
                tone: Math.floor(rng() * 3) as 0 | 1 | 2,
                district: -1,
                ward: -1,
              });
          }
        }
        walked += length;
      }
    }
  }

  // Countryside: fields, woods and meadows.
  const fields: Field[] = [];
  for (const ward of wards) {
    if (inner.has(ward.id) || ward.wet) continue;
    const rng = stream(seed, STAGE.country, ward.id);
    const near = distance(ward.centre, heart) < spec.radius * 1.9;
    const wood = ward.chance > (options.fields && near ? 0.88 : 0.8);
    if (options.fields && !wood && near) {
      const plots: { shape: Point[]; front: boolean }[] = [];
      subdivide(inset(ward.shape, 5), rng, area(ward.shape) / 3.5, [], plots);
      for (const plot of plots) {
        const shape = inset(plot.shape, 2.5);
        const middle = shape.length > 2 ? centroid(shape) : null;
        if (!middle || !isDry(middle, 20) || rng() < 0.12) continue;
        const [a, b] = shape;
        fields.push({
          shape,
          angle:
            Math.atan2(b![1] - a![1], b![0] - a![0]) +
            (rng() < 0.5 ? Math.PI / 2 : 0),
        });
      }
      if (rng() < 0.25) {
        const house = rectangle(ward.centre, rng() * Math.PI, 17, 11);
        if (house.every((p) => isDry(p, 8)) && !onRoad(ward.centre, 16))
          buildings.push({ shape: house, tone: 1, district: -1, ward: -1 });
      }
    } else {
      for (const p of scatter(ward.shape, rng, wood ? 16 : 55))
        if (rng() < (wood ? 0.8 : 0.35) && isDry(p, 8) && !onRoad(p, 12))
          trees.push({ x: p[0], y: p[1], r: 4 + rng() * 5 });
    }
  }

  // Piers along the part of the shore next to the town.
  const piers: Point[][] = [];
  if (options.coast) {
    const rng = stream(seed, STAGE.water, 1);
    for (
      let v = -spec.radius * 1.4;
      v < spec.radius * 1.4;
      v += 30 + rng() * 34
    ) {
      const foot = at(shore(v) - 3, v);
      const landward = at(shore(v) - spacing * 0.5, v);
      if (
        townWards.some((w) => inPolygon(landward, w.shape)) &&
        fromRiver(foot) > 14
      )
        piers.push([foot, at(shore(v) + 24 + rng() * 26, v)]);
    }
  }

  // Districts and their names.
  const nameRng = stream(seed, STAGE.names, options.nameSeed);
  const namer = createNamer();
  const name = namer(nameRng);
  const districts: District[] = [];
  const homes = townWards.filter((w) => w !== castle);
  if (spec.districts) {
    const seeds = [start];
    while (seeds.length < spec.districts) {
      const gap = (w: Ward) =>
        Math.min(...seeds.map((s) => distance(s.centre, w.centre)));
      const next = [...homes].sort((a, b) => gap(b) - gap(a))[0];
      if (!next || seeds.includes(next)) break;
      seeds.push(next);
    }
    const groups = seeds.map(() => [] as Ward[]);
    for (const ward of homes) {
      const gaps = seeds.map((s) => distance(s.centre, ward.centre));
      groups[gaps.indexOf(Math.min(...gaps))]!.push(ward);
    }
    const pool: DistrictKind[] = [...DISTRICT_POOL];
    const used = new Set<DistrictKind>();
    for (const group of groups) {
      if (!group.length) continue;
      const trait: DistrictKind | undefined =
        group.includes(start) && !used.has("centre")
          ? "centre"
          : !used.has("port") &&
              group.some((w) => dry(w.centre) < spacing * 0.9)
            ? "port"
            : !used.has("temple") && temple && group.includes(temple)
              ? "temple"
              : !used.has("river") &&
                  group.some((w) => fromRiver(w.centre) < spacing * 0.5)
                ? "river"
                : undefined;
      const kind =
        trait ?? pool.splice(Math.floor(nameRng() * pool.length), 1)[0]!;
      used.add(kind);
      const middle = centroid(group.map((w) => w.centre));
      let xx = 0;
      let yy = 0;
      let xy = 0;
      for (const w of group) {
        const dx = w.centre[0] - middle[0];
        const dy = w.centre[1] - middle[1];
        xx += dx * dx;
        yy += dy * dy;
        xy += dx * dy;
      }
      const axis = 0.5 * Math.atan2(2 * xy, xx - yy);
      for (const house of buildings)
        if (group.some((w) => w.id === house.ward))
          house.district = districts.length;
      districts.push({
        kind,
        name: words[kind](namer(nameRng)),
        x: middle[0],
        y: middle[1],
        angle: Math.max(-0.9, Math.min(0.9, axis)),
      });
    }
  }
  if (castle)
    districts.push({
      kind: "castle",
      name: words.castle(name),
      x: castle.centre[0],
      // Below the keep, not over it.
      y: castle.centre[1] + spacing * 0.34,
      angle: 0,
    });

  return {
    seed,
    name,
    metres: spec.metres,
    sea,
    river,
    fields,
    greens: greens.map((w) => inset(w.shape, spec.street)),
    plaza: plaza
      ? inset(plaza.shape, size === "village" ? spacing * 0.22 : spec.street)
      : null,
    fountain: plaza ? plaza.centre : null,
    roads,
    streets,
    bridges,
    piers,
    buildings: buildings.map(({ ward: _, ...house }) => house),
    temple: templeShape,
    keep,
    walls,
    towers,
    gates: options.walls ? gateList : [],
    trees,
    districts,
  };
}

/** A rough number of inhabitants, for the game master. */
export const population = (town: Town) =>
  Math.round((town.buildings.length * 5) / 10) * 10;
