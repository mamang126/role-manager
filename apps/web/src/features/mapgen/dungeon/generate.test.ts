import { describe, expect, test } from "bun:test";
import {
  DungeonSchema,
  MAX_MESSAGE_BYTES,
  type Dungeon,
} from "@role-manager/protocol";
import {
  DEFAULT_OPTIONS,
  DUNGEON_SIZES,
  DUNGEON_THEMES,
  SIZE_SPEC,
  generateDungeon,
  type DungeonOptions,
  type DungeonWords,
} from "./generate";

const words: DungeonWords = {
  name: (theme, place) => `${theme} of ${place}`,
  room: (kind) => ({
    title: kind,
    look: `look of ${kind}`,
    hint: `hint of ${kind}`,
  }),
  trapHere: "trap here",
  secretHere: "secret here",
  lockedHere: (room) => `locked, key in ${room}`,
  keyHere: (room) => `key of ${room}`,
};

const make = (extra: Partial<DungeonOptions> = {}) =>
  generateDungeon({ ...DEFAULT_OPTIONS, seed: 1, ...extra }, words);

/** The area of every floor cell, by `y * width + x`. */
function areaCells(dungeon: Dungeon): Map<number, number> {
  const cells = new Map<number, number>();
  for (const area of dungeon.areas)
    for (const [x, y, w, h] of area.rects)
      for (let j = y; j < y + h; j++)
        for (let i = x; i < x + w; i++)
          cells.set(j * dungeon.width + i, area.id);
  return cells;
}

/** The areas on the two sides of a door. */
function doorSides(
  dungeon: Dungeon,
  cells: Map<number, number>,
  door: Dungeon["doors"][number],
): number[] {
  const step = door.axis === "x" ? 1 : dungeon.width;
  const at = door.y * dungeon.width + door.x;
  return [cells.get(at - step), cells.get(at + step)].filter(
    (id): id is number => id !== undefined,
  );
}

const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);

/** The areas that can be walked to from the way in, not going through the given doors. */
function reach(dungeon: Dungeon, blocked = new Set<number>()): Set<number> {
  const cells = areaCells(dungeon);
  const { width } = dungeon;
  const links = new Map<number, number[]>(dungeon.areas.map((a) => [a.id, []]));
  const join = (a: number, b: number) => {
    links.get(a)!.push(b);
    links.get(b)!.push(a);
  };
  for (const [at, id] of cells)
    for (const next of [cells.get(at + 1), cells.get(at + width)])
      if (next !== undefined && next !== id) join(id, next);
  for (const door of dungeon.doors) {
    const [a, b] = doorSides(dungeon, cells, door);
    if (!blocked.has(door.id)) join(a!, b!);
  }
  const up = dungeon.stairs.find((s) => !s.down)!;
  const seen = new Set([cells.get(up.y * width + up.x)!]);
  for (const id of seen) for (const next of links.get(id)!) seen.add(next);
  return seen;
}

describe("generateDungeon", () => {
  test("the same options give the same dungeon; another seed, another one", () => {
    expect(make()).toEqual(make());
    expect(make({ seed: 2 })).not.toEqual(make());
  });

  for (const size of DUNGEON_SIZES) {
    test(`${size}: valid, connected and close to the number of rooms asked`, () => {
      const spec = SIZE_SPEC[size];
      for (const seed of SEEDS) {
        const dungeon = make({ seed, size });
        const parsed = DungeonSchema.safeParse(dungeon);
        expect(parsed.error?.issues).toBeUndefined();
        const rooms = dungeon.areas.filter((a) => a.kind === "room");
        expect(rooms.length).toBeGreaterThanOrEqual(spec.rooms * 0.75);
        expect(reach(dungeon).size).toBe(dungeon.areas.length);
        expect(rooms.map((r) => r.number!).sort((a, b) => a - b)).toEqual(
          rooms.map((_, i) => i + 1),
        );
        expect(JSON.stringify(dungeon).length).toBeLessThan(
          MAX_MESSAGE_BYTES / 2,
        );
      }
    });
  }

  test("every door stands between two areas, with rock on both sides", () => {
    for (const seed of SEEDS) {
      const dungeon = make({ seed, size: "large" });
      const cells = areaCells(dungeon);
      for (const door of dungeon.doors) {
        const at = door.y * dungeon.width + door.x;
        const across = door.axis === "x" ? dungeon.width : 1;
        expect(cells.has(at)).toBe(false);
        expect(doorSides(dungeon, cells, door)).toHaveLength(2);
        expect(cells.has(at - across)).toBe(false);
        expect(cells.has(at + across)).toBe(false);
      }
    }
  });

  test("areas do not overlap and leave a wall of rock around the map", () => {
    for (const seed of SEEDS) {
      const dungeon = make({ seed });
      const size = dungeon.areas
        .flatMap((a) => a.rects)
        .reduce((sum, [, , w, h]) => sum + w * h, 0);
      expect(areaCells(dungeon).size).toBe(size);
      for (const [x, y, w, h] of dungeon.areas.flatMap((a) => a.rects)) {
        expect(Math.min(x, y)).toBeGreaterThanOrEqual(2);
        expect(x + w).toBeLessThanOrEqual(dungeon.width - 2);
        expect(y + h).toBeLessThanOrEqual(dungeon.height - 2);
      }
    }
  });

  test("changing what is inside does not move a wall", () => {
    const plan = (d: Dungeon) => ({
      areas: d.areas.map((a) => a.rects),
      doors: d.doors.map((door) => [door.x, door.y]),
    });
    const full = make({ seed: 7 });
    for (const theme of DUNGEON_THEMES) {
      const bare = make({
        seed: 7,
        theme,
        secrets: false,
        locked: false,
        traps: false,
        contents: false,
      });
      expect(plan(bare)).toEqual(plan(full));
      expect(bare.doors.every((d) => d.kind === "door")).toBe(true);
      expect(bare.traps).toEqual([]);
      expect(bare.props).toEqual([]);
      expect(bare.areas.some((a) => a.title || a.note)).toBe(false);
    }
  });

  test("the way out is never only behind a secret door", () => {
    for (const seed of SEEDS) {
      const dungeon = make({ seed });
      const secrets = new Set(
        dungeon.doors.filter((d) => d.kind === "secret").map((d) => d.id),
      );
      expect(secrets.size).toBeGreaterThan(0);
      const down = dungeon.stairs.find((s) => s.down)!;
      const exit = areaCells(dungeon).get(down.y * dungeon.width + down.x)!;
      expect(reach(dungeon, secrets).has(exit)).toBe(true);
    }
  });

  test("a key can be reached without opening a locked or a secret door", () => {
    let locks = 0;
    for (const seed of SEEDS) {
      const dungeon = make({ seed });
      const closed = new Set(
        dungeon.doors.filter((d) => d.kind !== "door").map((d) => d.id),
      );
      const open = reach(dungeon, closed);
      locks += dungeon.doors.filter((d) => d.kind === "locked").length;
      for (const area of dungeon.areas) {
        if (area.note?.includes("key of")) {
          expect(open.has(area.id)).toBe(true);
        }
      }
    }
    expect(locks).toBeGreaterThan(SEEDS.length / 2);
  });

  test("nothing stands on the stairs or on another thing, nor in front of a door", () => {
    for (const seed of SEEDS) {
      const dungeon = make({ seed, size: "large", theme: "fortress" });
      const places = [
        ...dungeon.stairs,
        ...dungeon.traps,
        ...dungeon.props,
      ].map((i) => `${i.x},${i.y}`);
      expect(new Set(places).size).toBe(places.length);
      for (const prop of dungeon.props) {
        for (const door of dungeon.doors) {
          expect(
            Math.abs(door.x - prop.x) + Math.abs(door.y - prop.y),
          ).toBeGreaterThan(1);
        }
      }
    }
  });
});
