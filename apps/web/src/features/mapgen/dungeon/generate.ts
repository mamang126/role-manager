import type {
  CellRect,
  Dungeon,
  DungeonArea,
  DungeonDoor,
  DungeonProp,
} from "@role-manager/protocol";
import { createNamer } from "../names";
import { createRng, type Rng } from "../random";

/*
 * Dungeon generator (D-84). Pure and seeded. Rooms grow one from another, by a door or a
 * corridor, over solid rock; a few more passages close loops. Each decision has its own
 * stream of chance, so changing an option does not redo the map.
 */

export const DUNGEON_SIZES = ["small", "medium", "large"] as const;
export type DungeonSize = (typeof DUNGEON_SIZES)[number];

export const DUNGEON_THEMES = ["crypt", "fortress", "lair"] as const;
export type DungeonTheme = (typeof DUNGEON_THEMES)[number];

export const ROOM_KINDS = [
  "entrance",
  "exit",
  "ossuary",
  "chapel",
  "tomb",
  "embalming",
  "library",
  "vestry",
  "well",
  "barracks",
  "armory",
  "kitchen",
  "hall",
  "prison",
  "treasury",
  "den",
  "nest",
  "larder",
  "shrine",
  "collapsed",
] as const;
export type RoomKind = (typeof ROOM_KINDS)[number];

export interface DungeonOptions {
  seed: number;
  size: DungeonSize;
  theme: DungeonTheme;
  secrets: boolean;
  locked: boolean;
  traps: boolean;
  contents: boolean;
}

export const DEFAULT_OPTIONS: Omit<DungeonOptions, "seed"> = {
  size: "medium",
  theme: "crypt",
  secrets: true,
  locked: true,
  traps: true,
  contents: true,
};

/** The texts that go inside the dungeon, in the language of the game master. */
export interface DungeonWords {
  name(theme: DungeonTheme, place: string): string;
  room(kind: RoomKind): { title: string; look: string; hint: string };
  trapHere: string;
  secretHere: string;
  lockedHere(keyRoom: number): string;
  keyHere(lockedRoom: number): string;
}

export const SIZE_SPEC: Record<
  DungeonSize,
  {
    width: number;
    height: number;
    rooms: number;
    secrets: number;
    locks: number;
  }
> = {
  small: { width: 36, height: 26, rooms: 8, secrets: 1, locks: 1 },
  medium: { width: 48, height: 34, rooms: 14, secrets: 2, locks: 1 },
  large: { width: 64, height: 44, rooms: 24, secrets: 3, locks: 2 },
};

const POOLS: Record<DungeonTheme, readonly RoomKind[]> = {
  crypt: [
    "ossuary",
    "chapel",
    "tomb",
    "embalming",
    "library",
    "vestry",
    "well",
  ],
  fortress: [
    "barracks",
    "armory",
    "kitchen",
    "hall",
    "prison",
    "treasury",
    "chapel",
  ],
  lair: ["den", "nest", "larder", "shrine", "well", "collapsed", "treasury"],
};

type PropKind = DungeonProp["kind"];

const FURNITURE: Record<RoomKind, readonly PropKind[]> = {
  entrance: [],
  exit: ["statue", "statue"],
  ossuary: ["rubble", "rubble", "barrel"],
  chapel: ["altar", "statue", "pillar", "pillar"],
  tomb: ["sarcophagus", "pillar", "pillar"],
  embalming: ["table", "table", "barrel"],
  library: ["table", "chest", "table"],
  vestry: ["chest", "table"],
  well: ["well"],
  barracks: ["bed", "bed", "bed", "chest"],
  armory: ["barrel", "barrel", "chest", "table"],
  kitchen: ["table", "barrel", "barrel"],
  hall: ["pillar", "pillar", "pillar", "pillar", "table"],
  prison: ["barrel", "rubble"],
  treasury: ["chest", "chest", "chest", "statue"],
  den: ["rubble", "rubble"],
  nest: ["rubble", "rubble", "rubble"],
  larder: ["barrel", "barrel", "barrel"],
  shrine: ["altar", "statue"],
  collapsed: ["rubble", "rubble", "rubble", "rubble"],
};

/** Where in a room each thing likes to be. */
const CENTRE: ReadonlySet<PropKind> = new Set([
  "sarcophagus",
  "table",
  "well",
  "pillar",
]);
const WALL: ReadonlySet<PropKind> = new Set([
  "chest",
  "barrel",
  "bed",
  "altar",
  "statue",
]);

const ROCK = -1;
const DOOR = -2;
/** North, east, south, west. */
const DIRS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;
/** Rock left around the whole map. */
const MARGIN = 2;

type Cell = [number, number];

interface Room {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Layout {
  width: number;
  height: number;
  /** Area id of every cell, `ROCK` or `DOOR`. */
  grid: Int16Array;
  areas: DungeonArea[];
  rooms: Room[];
  doors: DungeonDoor[];
  /** Doors added to close a loop. */
  loops: Set<number>;
}

const between = (rng: Rng, from: number, to: number) =>
  from + Math.floor(rng() * (to - from + 1));

function shuffle<T>(rng: Rng, list: readonly T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

function roomSide(rng: Rng): number {
  const roll = rng();
  return roll < 0.2 ? 3 : roll < 0.6 ? 5 : roll < 0.88 ? 7 : 9;
}

function inside(layout: Layout, x: number, y: number): boolean {
  return (
    x >= MARGIN &&
    y >= MARGIN &&
    x < layout.width - MARGIN &&
    y < layout.height - MARGIN
  );
}

const at = (layout: Layout, x: number, y: number) =>
  layout.grid[y * layout.width + x]!;

/** Whether the eight cells around one hold nothing but rock or what is allowed. */
function alone(
  layout: Layout,
  x: number,
  y: number,
  allowed: number = ROCK,
): boolean {
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const id = at(layout, x + dx, y + dy);
      if (id !== ROCK && id !== allowed) return false;
    }
  return true;
}

/** Whether a room fits there, touching nothing; `path` is a corridor still to be dug. */
function fits(layout: Layout, room: Omit<Room, "id">, path: Cell[]): boolean {
  const end = path.at(-1);
  for (let y = room.y; y < room.y + room.h; y++)
    for (let x = room.x; x < room.x + room.w; x++) {
      if (!inside(layout, x, y) || !alone(layout, x, y)) return false;
      for (const [px, py] of path) {
        if (px === end![0] && py === end![1]) {
          if (px === x && py === y) return false;
        } else if (Math.abs(px - x) <= 1 && Math.abs(py - y) <= 1) return false;
      }
    }
  return true;
}

function fill(layout: Layout, rects: readonly CellRect[], id: number) {
  for (const [x, y, w, h] of rects)
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) layout.grid[j * layout.width + i] = id;
}

function addRoom(layout: Layout, room: Omit<Room, "id">, cut: boolean) {
  const { x, y, w, h } = room;
  const id = layout.areas.length;
  const rects: CellRect[] = cut
    ? [
        [x + 1, y, w - 2, h],
        [x, y + 1, 1, h - 2],
        [x + w - 1, y + 1, 1, h - 2],
      ]
    : [[x, y, w, h]];
  layout.areas.push({ id, kind: "room", rects });
  layout.rooms.push({ ...room, id });
  fill(layout, rects, id);
}

function addDoor(layout: Layout, [x, y]: Cell, dir: number) {
  layout.doors.push({
    id: layout.doors.length,
    x,
    y,
    axis: dir % 2 ? "x" : "y",
    kind: "door",
  });
  layout.grid[y * layout.width + x] = DOOR;
}

const bounds = (cells: Cell[]): CellRect => {
  const xs = cells.map((c) => c[0]);
  const ys = cells.map((c) => c[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return [x, y, Math.max(...xs) - x + 1, Math.max(...ys) - y + 1];
};

/**
 * Digs a passage: its ends may be doors, the rest is a corridor. `legs` are its straight
 * stretches with the direction of each.
 */
function addPassage(
  layout: Layout,
  legs: { cells: Cell[]; dir: number }[],
  doorFirst: boolean,
  doorLast: boolean,
) {
  const path = legs.flatMap((leg) => leg.cells);
  if (path.length === 1) {
    addDoor(layout, path[0]!, legs[0]!.dir);
    return;
  }
  const first = path[0]!;
  const last = path.at(-1)!;
  const kept = (cell: Cell) =>
    !(doorFirst && cell === first) && !(doorLast && cell === last);
  const rects = legs
    .map((leg) => leg.cells.filter(kept))
    .filter((cells) => cells.length > 0)
    .map(bounds);
  const id = layout.areas.length;
  layout.areas.push({ id, kind: "corridor", rects });
  fill(layout, rects, id);
  if (doorFirst) addDoor(layout, first, legs[0]!.dir);
  if (doorLast) addDoor(layout, last, legs.at(-1)!.dir);
}

/** One try at a new room next to an existing one. */
function grow(layout: Layout, rng: Rng): boolean {
  const parent = layout.rooms[between(rng, 0, layout.rooms.length - 1)]!;
  const dir = between(rng, 0, 3);
  const [dx, dy] = DIRS[dir]!;
  // A cell of that wall of the parent, never a corner.
  const start: Cell = [
    dx === 0
      ? parent.x + between(rng, 1, parent.w - 2)
      : parent.x + (dx > 0 ? parent.w - 1 : 0),
    dy === 0
      ? parent.y + between(rng, 1, parent.h - 2)
      : parent.y + (dy > 0 ? parent.h - 1 : 0),
  ];

  const legs: { cells: Cell[]; dir: number }[] = [];
  let from = start;
  const leg = (length: number, way: number) => {
    const [lx, ly] = DIRS[way]!;
    const cells: Cell[] = [];
    for (let i = 1; i <= length; i++)
      cells.push([from[0] + lx * i, from[1] + ly * i]);
    legs.push({ cells, dir: way });
    from = cells.at(-1)!;
  };

  if (rng() < 0.3) leg(1, dir);
  else if (rng() < 0.6) leg(between(rng, 3, 7), dir);
  else {
    leg(between(rng, 2, 5), dir);
    leg(between(rng, 2, 5), (dir + (rng() < 0.5 ? 1 : 3)) % 4);
  }

  const path = legs.flatMap((l) => l.cells);
  for (const [i, [x, y]] of path.entries()) {
    if (!inside(layout, x, y)) return false;
    if (!alone(layout, x, y, i === 0 ? parent.id : ROCK)) return false;
  }

  const way = legs.at(-1)!.dir;
  const [wx, wy] = DIRS[way]!;
  const w = roomSide(rng);
  const h = roomSide(rng);
  const room = {
    x:
      wx === 0
        ? from[0] - between(rng, 1, w - 2)
        : wx > 0
          ? from[0] + 1
          : from[0] - w,
    y:
      wy === 0
        ? from[1] - between(rng, 1, h - 2)
        : wy > 0
          ? from[1] + 1
          : from[1] - h,
    w,
    h,
  };
  if (!fits(layout, room, path)) return false;

  addRoom(layout, room, w >= 5 && h >= 5 && rng() < 0.2);
  const single = path.length === 1;
  addPassage(layout, legs, single || rng() < 0.55, rng() < 0.55);
  return true;
}

/** Straight passages between two rooms that are not joined yet. */
function closeLoops(layout: Layout, rng: Rng) {
  const joined = new Set<string>();
  const key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  for (const [a, links] of adjacency(layout))
    for (const link of links) joined.add(key(a, link.to));

  const candidates: { from: Room; dir: number; start: Cell }[] = [];
  for (const from of layout.rooms)
    for (let dir = 0; dir < 4; dir++) {
      const [dx, dy] = DIRS[dir]!;
      const length = dx === 0 ? from.w : from.h;
      for (let i = 1; i < length - 1; i++)
        candidates.push({
          from,
          dir,
          start: [
            dx === 0 ? from.x + i : from.x + (dx > 0 ? from.w - 1 : 0),
            dy === 0 ? from.y + i : from.y + (dy > 0 ? from.h - 1 : 0),
          ],
        });
    }

  let wanted = Math.max(1, Math.round(layout.rooms.length / 6));
  for (const { from, dir, start } of shuffle(rng, candidates)) {
    if (wanted === 0) return;
    const [dx, dy] = DIRS[dir]!;
    const path: Cell[] = [];
    for (let k = 1; k <= 7; k++) {
      const x = start[0] + dx * k;
      const y = start[1] + dy * k;
      const id = at(layout, x, y);
      if (id === ROCK) {
        // Walls on both sides: the passage runs through solid rock.
        if (
          !inside(layout, x, y) ||
          at(layout, x + dy, y + dx) !== ROCK ||
          at(layout, x - dy, y - dx) !== ROCK
        )
          break;
        path.push([x, y]);
        continue;
      }
      const to = layout.areas[id];
      const squarely =
        to?.kind === "room" &&
        at(layout, x + dy, y + dx) === id &&
        at(layout, x - dy, y - dx) === id;
      if (squarely && path.length > 0 && !joined.has(key(from.id, id))) {
        const before = layout.doors.length;
        addPassage(
          layout,
          [{ cells: path, dir }],
          true,
          path.length > 2 && rng() < 0.5,
        );
        for (let d = before; d < layout.doors.length; d++) layout.loops.add(d);
        joined.add(key(from.id, id));
        wanted--;
      }
      break;
    }
  }
}

interface Link {
  to: number;
  /** The door on the way, if there is one. */
  door: number | null;
}

/** Which areas can be walked into from each one. */
function adjacency(layout: Layout): Map<number, Link[]> {
  const links = new Map<number, Link[]>(layout.areas.map((a) => [a.id, []]));
  const join = (a: number, b: number, door: number | null) => {
    if (links.get(a)!.some((l) => l.to === b && l.door === door)) return;
    links.get(a)!.push({ to: b, door });
    links.get(b)!.push({ to: a, door });
  };
  const { width, grid } = layout;
  for (let i = 0; i < grid.length; i++) {
    const a = grid[i]!;
    if (a < 0) continue;
    for (const b of [grid[i + 1]!, grid[i + width]!])
      if (b >= 0 && b !== a) join(a, b, null);
  }
  for (const door of layout.doors) {
    const step = door.axis === "x" ? 1 : width;
    const i = door.y * width + door.x;
    const a = grid[i - step]!;
    const b = grid[i + step]!;
    if (a >= 0 && b >= 0) join(a, b, door.id);
  }
  return links;
}

/** Steps from `start` to every area that can be reached without the blocked doors. */
function distances(
  links: Map<number, Link[]>,
  start: number,
  blocked: ReadonlySet<number>,
): Map<number, number> {
  const seen = new Map([[start, 0]]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i]!;
    for (const { to, door } of links.get(id)!) {
      if (seen.has(to) || (door !== null && blocked.has(door))) continue;
      seen.set(to, seen.get(id)! + 1);
      queue.push(to);
    }
  }
  return seen;
}

function dig(seed: number, size: DungeonSize): Layout {
  const spec = SIZE_SPEC[size];
  const rng = createRng(seed);
  const layout: Layout = {
    width: spec.width,
    height: spec.height,
    grid: new Int16Array(spec.width * spec.height).fill(ROCK),
    areas: [],
    rooms: [],
    doors: [],
    loops: new Set(),
  };
  // The way in is at the bottom, somewhere around the middle.
  addRoom(
    layout,
    {
      x: Math.floor(spec.width / 2) - 2 + between(rng, -4, 4),
      y: spec.height - MARGIN - 5,
      w: 5,
      h: 5,
    },
    false,
  );
  for (let i = 0; i < 4000 && layout.rooms.length < spec.rooms; i++)
    grow(layout, rng);
  closeLoops(layout, rng);
  return layout;
}

/** The rooms reached from an area through open corridors, itself if it is one. */
function roomsBy(
  layout: Layout,
  links: Map<number, Link[]>,
  start: number,
): number[] {
  const seen = new Set([start]);
  const found: number[] = [];
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i]!;
    if (layout.areas[id]!.kind === "room") {
      found.push(id);
      continue;
    }
    for (const { to, door } of links.get(id)!)
      if (door === null && !seen.has(to)) {
        seen.add(to);
        queue.push(to);
      }
  }
  return found;
}

export function generateDungeon(
  options: DungeonOptions,
  words: DungeonWords,
): Dungeon {
  const { seed, size, theme } = options;
  const spec = SIZE_SPEC[size];

  // A cramped start can leave few rooms: dig again and keep the fullest.
  let layout = dig(seed, size);
  for (let i = 1; i < 6 && layout.rooms.length < spec.rooms; i++) {
    const other = dig(seed + i * 7919, size);
    if (other.rooms.length > layout.rooms.length) layout = other;
  }

  const links = adjacency(layout);
  const entrance = 0;
  const far = distances(links, entrance, new Set());
  const order = [...layout.rooms]
    .map((r) => r.id)
    .sort((a, b) => far.get(a)! - far.get(b)! || a - b);
  const exit = order.at(-1)!;
  const numbers = new Map(order.map((id, i) => [id, i + 1]));

  /** The rooms a door leads to, the nearer to the way in first. */
  const sides = (door: DungeonDoor) => {
    const step = door.axis === "x" ? 1 : layout.width;
    const i = door.y * layout.width + door.x;
    return [layout.grid[i - step]!, layout.grid[i + step]!]
      .sort((a, b) => far.get(a)! - far.get(b)!)
      .flatMap((id) => roomsBy(layout, links, id));
  };
  const cutOff = (blocked: ReadonlySet<number>) => {
    const seen = distances(links, entrance, blocked);
    return layout.rooms.filter((r) => !seen.has(r.id)).map((r) => r.id);
  };

  const secrets = new Set<number>();
  if (options.secrets) {
    const rng = createRng(seed + 303);
    const shuffled = shuffle(rng, layout.doors);
    // First the shortcuts, then doors that hide a room or two off the way out.
    const preferred = [
      ...shuffled.filter((d) => layout.loops.has(d.id)),
      ...shuffled.filter((d) => !layout.loops.has(d.id)),
    ];
    for (const door of preferred) {
      if (secrets.size >= spec.secrets) break;
      const lost = cutOff(new Set([...secrets, door.id]));
      if (lost.length > 2 * spec.secrets || lost.includes(exit)) continue;
      secrets.add(door.id);
    }
  }

  const locks = new Map<number, number>();
  if (options.locked) {
    const rng = createRng(seed + 404);
    for (const door of shuffle(rng, layout.doors)) {
      if (locks.size >= spec.locks) break;
      if (secrets.has(door.id)) continue;
      const blocked = new Set([...secrets, ...locks.keys(), door.id]);
      const lost = cutOff(blocked);
      // A lock that keeps nothing away is no puzzle.
      if (lost.length === cutOff(new Set(secrets)).length) continue;
      const open = distances(links, entrance, blocked);
      const places = order.filter((id) => id !== entrance && open.has(id));
      if (places.length === 0) continue;
      const key = places[between(rng, 0, places.length - 1)]!;
      locks.set(door.id, key);
    }
  }
  const doors = layout.doors.map((door): DungeonDoor => ({
    ...door,
    kind: secrets.has(door.id)
      ? "secret"
      : locks.has(door.id)
        ? "locked"
        : "door",
  }));

  const roomOf = (id: number) => layout.rooms.find((r) => r.id === id)!;
  const way = roomOf(entrance);
  const out = roomOf(exit);
  const stairs: Dungeon["stairs"] = [
    { x: way.x + 2, y: way.y + way.h - 1, axis: "y", down: false },
    {
      x: out.x + Math.floor(out.w / 2),
      y: out.y + Math.floor(out.h / 2),
      axis: "x",
      down: true,
    },
  ];
  const taken = new Set(stairs.map((s) => s.y * layout.width + s.x));

  /** Cells of a room that are not in front of a way in or out. */
  const free = (id: number) => {
    const cells: Cell[] = [];
    const room = roomOf(id);
    for (let y = room.y; y < room.y + room.h; y++)
      for (let x = room.x; x < room.x + room.w; x++) {
        if (at(layout, x, y) !== id || taken.has(y * layout.width + x))
          continue;
        const doorway = DIRS.some(([dx, dy]) => {
          const next = at(layout, x + dx, y + dy);
          return next === DOOR || (next >= 0 && next !== id);
        });
        if (!doorway) cells.push([x, y]);
      }
    return cells;
  };

  const trapped = new Set<number>();
  const traps: Dungeon["traps"] = [];
  if (options.traps) {
    const rng = createRng(seed + 505);
    const corridors = shuffle(
      rng,
      layout.areas.filter((a) => a.kind === "corridor"),
    );
    const rooms = shuffle(
      rng,
      order.filter((id) => id !== entrance),
    );
    const wanted = Math.max(1, Math.round(layout.rooms.length / 5));
    for (let i = 0; traps.length < wanted && i < corridors.length * 2; i++) {
      const inRoom = i % 2 === 1;
      let cell: Cell | undefined;
      if (inRoom) {
        const id = rooms[(i >> 1) % rooms.length]!;
        const cells = free(id);
        cell = cells[between(rng, 0, cells.length - 1)];
        if (cell) trapped.add(id);
      } else {
        const corridor = corridors[i >> 1];
        if (!corridor) continue;
        const [x, y, w, h] = corridor.rects[0]!;
        cell = [x + between(rng, 0, w - 1), y + between(rng, 0, h - 1)];
      }
      if (!cell || taken.has(cell[1] * layout.width + cell[0])) continue;
      taken.add(cell[1] * layout.width + cell[0]);
      traps.push({ id: traps.length, x: cell[0], y: cell[1] });
    }
  }

  const kinds = new Map<number, RoomKind>();
  {
    const rng = createRng(seed + 202);
    let bag: RoomKind[] = [];
    for (const id of order) {
      if (id === entrance) kinds.set(id, "entrance");
      else if (id === exit) kinds.set(id, "exit");
      else {
        if (bag.length === 0) bag = shuffle(rng, POOLS[theme]);
        kinds.set(id, bag.pop()!);
      }
    }
  }

  const props: DungeonProp[] = [];
  if (options.contents) {
    const rng = createRng(seed + 606);
    for (const id of order) {
      for (const kind of FURNITURE[kinds.get(id)!]) {
        const cells = shuffle(rng, free(id));
        const touches = ([x, y]: Cell) =>
          DIRS.some(([dx, dy]) => at(layout, x + dx, y + dy) === ROCK);
        const spot = CENTRE.has(kind)
          ? cells.find((c) => !touches(c))
          : WALL.has(kind)
            ? cells.find(touches)
            : cells[0];
        if (!spot) continue;
        taken.add(spot[1] * layout.width + spot[0]);
        props.push({ x: spot[0], y: spot[1], kind });
      }
    }
  }

  const lines = new Map<number, string[]>(order.map((id) => [id, []]));
  const add = (id: number, line: string) => {
    if (!lines.get(id)!.includes(line)) lines.get(id)!.push(line);
  };
  if (options.contents)
    for (const id of order) {
      const { look, hint } = words.room(kinds.get(id)!);
      lines.get(id)!.push(look, hint);
    }
  for (const id of trapped) add(id, words.trapHere);
  for (const door of layout.doors) {
    const rooms = sides(door);
    if (secrets.has(door.id)) for (const id of rooms) add(id, words.secretHere);
    const key = locks.get(door.id);
    if (key !== undefined) {
      for (const id of rooms) add(id, words.lockedHere(numbers.get(key)!));
      add(key, words.keyHere(numbers.get(rooms.at(-1)!)!));
    }
  }

  const areas = layout.areas.map((area): DungeonArea => {
    if (area.kind === "corridor") return area;
    const note = lines.get(area.id)!.join("\n").slice(0, 700);
    return {
      ...area,
      number: numbers.get(area.id)!,
      ...(options.contents
        ? { title: words.room(kinds.get(area.id)!).title }
        : {}),
      ...(note ? { note } : {}),
    };
  });

  return {
    name: words.name(theme, createNamer()(createRng(seed + 101))),
    width: layout.width,
    height: layout.height,
    areas,
    doors,
    stairs,
    traps,
    props,
  };
}
