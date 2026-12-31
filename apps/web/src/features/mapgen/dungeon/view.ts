import {
  DUNGEON_CELL,
  type CellRect,
  type Dungeon,
  type DungeonDoor,
  type GmDungeon,
  type PublicDungeon,
} from "@role-manager/protocol";

/*
 * What the browser needs to draw and tap a dungeon (D-84). What the table may see is
 * decided by the server; the game master's view here only marks what that is.
 */

/** A dungeon as it is drawn, whoever looks at it. */
export interface DungeonDrawing {
  width: number;
  height: number;
  floor: CellRect[];
  /** `locked` and `secret` are only ever present for the game master. */
  doors: {
    x: number;
    y: number;
    axis: "x" | "y";
    open: boolean;
    locked?: boolean;
    secret?: boolean;
  }[];
  openings: PublicDungeon["openings"];
  stairs: PublicDungeon["stairs"];
  /** `armed` traps are not on the table yet. */
  traps: { x: number; y: number; armed?: boolean }[];
  props: PublicDungeon["props"];
  /** Game master only: what the table does not see, and the numbers of the rooms. */
  dark?: CellRect[];
  numbers?: { x: number; y: number; number: number }[];
  selected?: CellRect[];
}

/** The area of every floor cell, by `y * width + x`. */
export function areaCells(dungeon: Dungeon): Map<number, number> {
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
  door: DungeonDoor,
): number[] {
  const step = door.axis === "x" ? 1 : dungeon.width;
  const at = door.y * dungeon.width + door.x;
  return [cells.get(at - step), cells.get(at + step)].filter(
    (id): id is number => id !== undefined,
  );
}

/** The doors of an area, and of the corridors that open straight into it. */
export function doorsOf(dungeon: Dungeon, areaId: number): DungeonDoor[] {
  const cells = areaCells(dungeon);
  const near = new Set([areaId]);
  for (const [at, id] of cells)
    for (const next of [cells.get(at + 1), cells.get(at + dungeon.width)]) {
      if (next === undefined || next === id) continue;
      if (id === areaId) near.add(next);
      if (next === areaId) near.add(id);
    }
  return dungeon.doors.filter((door) =>
    doorSides(dungeon, cells, door).some((id) => near.has(id)),
  );
}

export type DungeonTarget =
  | { kind: "door"; id: number }
  | { kind: "trap"; id: number }
  | { kind: "area"; id: number };

/** What stands under a point of the map, in map units. */
export function targetAt(
  dungeon: Dungeon,
  x: number,
  y: number,
): DungeonTarget | null {
  const cx = Math.floor(x / DUNGEON_CELL);
  const cy = Math.floor(y / DUNGEON_CELL);
  if (cx < 0 || cy < 0 || cx >= dungeon.width || cy >= dungeon.height)
    return null;
  const here = (item: { x: number; y: number }) =>
    item.x === cx && item.y === cy;
  const door = dungeon.doors.find(here);
  if (door) return { kind: "door", id: door.id };
  const trap = dungeon.traps.find(here);
  if (trap) return { kind: "trap", id: trap.id };
  const area = areaCells(dungeon).get(cy * dungeon.width + cx);
  return area === undefined ? null : { kind: "area", id: area };
}

export const publicDrawing = (dungeon: PublicDungeon): DungeonDrawing => ({
  ...dungeon,
});

/** The whole dungeon, with what is still hidden from the table marked. */
export function gmDrawing(
  { data, state }: GmDungeon,
  selected: number | null = null,
): DungeonDrawing {
  const cells = areaCells(data);
  const revealed = new Set(state.revealed);
  const open = new Set(state.open);
  const found = new Set(state.found);
  const shownDoor = (door: DungeonDoor) =>
    (door.kind !== "secret" || found.has(door.id)) &&
    doorSides(data, cells, door).some((id) => revealed.has(id));
  const rooms = data.areas.filter((a) => a.number !== undefined);
  const lit = (x: number, y: number) =>
    revealed.has(cells.get(y * data.width + x) ?? -1);

  return {
    width: data.width,
    height: data.height,
    floor: [
      ...data.areas.flatMap((a) => a.rects),
      ...data.doors.map((d): CellRect => [d.x, d.y, 1, 1]),
    ],
    doors: data.doors.map((d) => ({
      x: d.x,
      y: d.y,
      axis: d.axis,
      open: open.has(d.id),
      locked: d.kind === "locked",
      secret: d.kind === "secret",
    })),
    openings: [],
    stairs: data.stairs,
    traps: data.traps.map((t) => ({
      x: t.x,
      y: t.y,
      armed: !(state.traps.includes(t.id) && lit(t.x, t.y)),
    })),
    props: data.props,
    dark: [
      ...data.areas.filter((a) => !revealed.has(a.id)).flatMap((a) => a.rects),
      ...data.doors
        .filter((d) => !shownDoor(d))
        .map((d): CellRect => [d.x, d.y, 1, 1]),
    ],
    numbers: rooms.map((area) => {
      // The corner of the room, out of the way of what stands in the middle.
      const x = Math.min(...area.rects.map((r) => r[0]));
      const y = Math.min(...area.rects.map((r) => r[1]));
      const first = area.rects.find((r) => r[1] === y)!;
      return { x: Math.max(x, first[0]), y, number: area.number! };
    }),
    selected: data.areas.find((a) => a.id === selected)?.rects ?? [],
  };
}

/** The box, in map units, around what a screen has to show of a dungeon. */
export function floorBounds(
  dungeon: PublicDungeon,
): { x: number; y: number; width: number; height: number } | null {
  if (dungeon.floor.length === 0) return null;
  const left = Math.min(...dungeon.floor.map((r) => r[0]));
  const top = Math.min(...dungeon.floor.map((r) => r[1]));
  const right = Math.max(...dungeon.floor.map((r) => r[0] + r[2]));
  const bottom = Math.max(...dungeon.floor.map((r) => r[1] + r[3]));
  // Some rock around, and never so close that one room fills the screen.
  const width = Math.max(right - left + 2, 16);
  const height = Math.max(bottom - top + 2, 10);
  return {
    x: ((left + right) / 2 - width / 2) * DUNGEON_CELL,
    y: ((top + bottom) / 2 - height / 2) * DUNGEON_CELL,
    width: width * DUNGEON_CELL,
    height: height * DUNGEON_CELL,
  };
}
