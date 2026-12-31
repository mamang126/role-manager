/*
 * What of a dungeon is in sight (D-84). Pure functions. The public view is built from the
 * revealed state, field by field, so nothing else of the dungeon can reach the table.
 */
import {
  DUNGEON_CELL,
  type CellRect,
  type Dungeon,
  type DungeonChange,
  type DungeonState,
  type GmDungeon,
  type PublicDungeon,
} from "@role-manager/protocol";

/** Nothing is revealed but the room with the way in, so there is something to start from. */
export function initialDungeonState(dungeon: Dungeon): DungeonState {
  const entry = dungeon.stairs.find((s) => !s.down);
  const area =
    (entry &&
      dungeon.areas.find((a) =>
        a.rects.some((r) => inRect(r, entry.x, entry.y)),
      )) ??
    dungeon.areas[0]!;
  return { revealed: [area.id], open: [], found: [], traps: [] };
}

const inRect = ([x, y, w, h]: CellRect, cx: number, cy: number) =>
  cx >= x && cy >= y && cx < x + w && cy < y + h;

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
export function doorSides(
  dungeon: Dungeon,
  cells: Map<number, number>,
  door: { x: number; y: number; axis: "x" | "y" },
): number[] {
  const step = door.axis === "x" ? 1 : dungeon.width;
  const at = door.y * dungeon.width + door.x;
  return [cells.get(at - step), cells.get(at + step)].filter(
    (id): id is number => id !== undefined,
  );
}

const set = (list: number[], id: number, present: boolean) =>
  present
    ? list.includes(id)
      ? list
      : [...list, id].sort((a, b) => a - b)
    : list.filter((other) => other !== id);

/** The state after one change, or `null` if it names something the dungeon has not. */
export function applyDungeonChange(
  dungeon: Dungeon,
  state: DungeonState,
  change: DungeonChange,
): DungeonState | null {
  switch (change.kind) {
    case "area":
      if (!dungeon.areas.some((a) => a.id === change.areaId)) return null;
      return {
        ...state,
        revealed: set(state.revealed, change.areaId, change.revealed),
      };
    case "door": {
      const door = dungeon.doors.find((d) => d.id === change.doorId);
      if (!door) return null;
      const open = set(state.open, door.id, change.open);
      if (!change.open) return { ...state, open };
      // Opening a door shows what is on both sides of it.
      const revealed = doorSides(dungeon, areaCells(dungeon), door).reduce(
        (list, id) => set(list, id, true),
        state.revealed,
      );
      const found =
        door.kind === "secret" ? set(state.found, door.id, true) : state.found;
      return { ...state, open, revealed, found };
    }
    case "trap":
      if (!dungeon.traps.some((t) => t.id === change.trapId)) return null;
      return {
        ...state,
        traps: set(state.traps, change.trapId, change.revealed),
      };
    case "all":
      // Covering everything also closes and forgets: the dungeon is as new.
      return change.revealed
        ? {
            ...state,
            revealed: dungeon.areas.map((a) => a.id).sort((a, b) => a - b),
          }
        : { revealed: [], open: [], found: [], traps: [] };
  }
}

/** The doors the table knows: next to something revealed, and not secret until found. */
function doorsInSight(
  dungeon: Dungeon,
  state: DungeonState,
  cells: Map<number, number>,
) {
  const revealed = new Set(state.revealed);
  const found = new Set(state.found);
  return dungeon.doors.filter(
    (door) =>
      (door.kind !== "secret" || found.has(door.id)) &&
      doorSides(dungeon, cells, door).some((id) => revealed.has(id)),
  );
}

/** Every cell in sight, by `y * width + x`. */
export function litCells({ data, state }: GmDungeon): Set<number> {
  const cells = areaCells(data);
  const revealed = new Set(state.revealed);
  const lit = new Set<number>();
  for (const [at, area] of cells) if (revealed.has(area)) lit.add(at);
  for (const door of doorsInSight(data, state, cells))
    lit.add(door.y * data.width + door.x);
  return lit;
}

/** Whether a point of the map, in map units, is in sight. */
export function isLit(
  lit: Set<number>,
  width: number,
  x: number,
  y: number,
): boolean {
  const cx = Math.floor(x / DUNGEON_CELL);
  const cy = Math.floor(y / DUNGEON_CELL);
  return cx >= 0 && cy >= 0 && cx < width && lit.has(cy * width + cx);
}

const byPlace = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  a.y - b.y || a.x - b.x;

/** Cells joined into rectangles, row by row: it says nothing about which area each was. */
function rectangles(lit: Set<number>, width: number): CellRect[] {
  const runs: CellRect[] = [];
  const open = new Map<string, CellRect>();
  const sorted = [...lit].sort((a, b) => a - b);
  for (let i = 0; i < sorted.length;) {
    const start = sorted[i]!;
    const y = Math.floor(start / width);
    let length = 1;
    while (
      sorted[i + length] === start + length &&
      Math.floor((start + length) / width) === y
    )
      length++;
    i += length;
    const x = start % width;
    const key = `${x},${length}`;
    const above = open.get(key);
    if (above && above[1] + above[3] === y) above[3]++;
    else {
      const rect: CellRect = [x, y, length, 1];
      open.set(key, rect);
      runs.push(rect);
    }
  }
  return runs;
}

export function publicDungeon(dungeon: GmDungeon): PublicDungeon {
  const { data, state } = dungeon;
  const { width, height } = data;
  const cells = areaCells(data);
  const lit = litCells(dungeon);
  const at = (x: number, y: number) => y * width + x;
  const doors = doorsInSight(data, state, cells);
  const open = new Set(state.open);

  const openings: PublicDungeon["openings"] = [];
  const openDoors = new Set(
    doors.filter((d) => open.has(d.id)).map((d) => at(d.x, d.y)),
  );
  for (const cellAt of [...lit].sort((a, b) => a - b)) {
    // A closed door is a wall as far as the other side goes.
    if (!cells.has(cellAt) && !openDoors.has(cellAt)) continue;
    const x = cellAt % width;
    const y = Math.floor(cellAt / width);
    for (const [side, i, j] of [
      ["n", x, y - 1],
      ["s", x, y + 1],
      ["w", x - 1, y],
      ["e", x + 1, y],
    ] as const) {
      if (i < 0 || j < 0 || i >= width || j >= height) continue;
      if (cells.has(at(i, j)) && !lit.has(at(i, j)))
        openings.push({ x, y, side });
    }
  }

  const seen = (item: { x: number; y: number }) => lit.has(at(item.x, item.y));
  return {
    width,
    height,
    floor: rectangles(lit, width),
    doors: doors
      .map((d) => ({ x: d.x, y: d.y, axis: d.axis, open: open.has(d.id) }))
      .sort(byPlace),
    openings,
    stairs: data.stairs
      .filter(seen)
      .map((s) => ({ x: s.x, y: s.y, axis: s.axis, down: s.down }))
      .sort(byPlace),
    traps: data.traps
      .filter((t) => state.traps.includes(t.id) && seen(t))
      .map((t) => ({ x: t.x, y: t.y }))
      .sort(byPlace),
    props: data.props
      .filter(seen)
      .map((p) => ({ x: p.x, y: p.y, kind: p.kind }))
      .sort(byPlace),
  };
}
