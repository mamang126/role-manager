import { describe, expect, test } from "bun:test";
import {
  DUNGEON_CELL,
  DungeonSchema,
  GmBoardEventSchema,
  PublicBoardEventSchema,
  PublicDungeonSchema,
  type Dungeon,
  type DungeonChange,
  type GmDungeon,
} from "@role-manager/protocol";
import {
  INITIAL_AUDIENCE_SEQ,
  diffScene,
  sceneSnapshot,
  tokenInSight,
  type BoardScene,
} from "./board";
import {
  applyDungeonChange,
  initialDungeonState,
  publicDungeon,
} from "./dungeon";

/*
 * Three rooms in a row:  [ 1 ] door [ 2 ] secret door [ 3 ]
 * Cells: room 1 is x 1–3, door at 4, room 2 is x 5–7, secret door at 8, room 3 is x 9–10.
 */
const data: Dungeon = DungeonSchema.parse({
  name: "La Cripta de prueba",
  width: 12,
  height: 6,
  areas: [
    {
      id: 0,
      kind: "room",
      number: 1,
      title: "Entrada",
      note: "Huele a humedad.",
      rects: [[1, 1, 3, 3]],
    },
    {
      id: 1,
      kind: "room",
      number: 2,
      title: "Osario",
      note: "Hay una trampa junto a la pared.",
      rects: [[5, 1, 3, 3]],
    },
    {
      id: 2,
      kind: "room",
      number: 3,
      title: "Tesoro",
      note: "El oro está bajo la losa.",
      rects: [[9, 1, 2, 3]],
    },
  ],
  doors: [
    { id: 0, x: 4, y: 2, axis: "x", kind: "locked" },
    { id: 1, x: 8, y: 2, axis: "x", kind: "secret" },
  ],
  stairs: [
    { x: 1, y: 1, axis: "x", down: false },
    { x: 10, y: 3, axis: "x", down: true },
  ],
  traps: [{ id: 0, x: 6, y: 1 }],
  props: [
    { x: 2, y: 3, kind: "barrel" },
    { x: 10, y: 1, kind: "chest" },
  ],
});

const start: GmDungeon = { data, state: initialDungeonState(data) };

function after(dungeon: GmDungeon, ...changes: DungeonChange[]): GmDungeon {
  return changes.reduce((current, change) => {
    const state = applyDungeonChange(current.data, current.state, change);
    expect(state).not.toBeNull();
    return { data: current.data, state: state! };
  }, dungeon);
}

const area = (areaId: number, revealed = true): DungeonChange => ({
  kind: "area",
  areaId,
  revealed,
});
const door = (doorId: number, open = true): DungeonChange => ({
  kind: "door",
  doorId,
  open,
});

/** Every cell of the public floor, as `x,y`. */
function floor(dungeon: GmDungeon): Set<string> {
  const cells = new Set<string>();
  for (const [x, y, w, h] of publicDungeon(dungeon).floor)
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) cells.add(`${i},${j}`);
  return cells;
}

describe("what the table sees of a dungeon", () => {
  test("at the start, the room of the way in and its closed door", () => {
    const view = publicDungeon(start);
    expect(PublicDungeonSchema.safeParse(view).success).toBe(true);
    expect(start.state.revealed).toEqual([0]);
    expect(floor(start).size).toBe(10);
    expect(view.doors).toEqual([{ x: 4, y: 2, axis: "x", open: false }]);
    expect(view.stairs).toEqual([{ x: 1, y: 1, axis: "x", down: false }]);
    expect(view.props).toEqual([{ x: 2, y: 3, kind: "barrel" }]);
    expect(view.openings).toEqual([]);
    expect(view.traps).toEqual([]);
  });

  test("never a name, a note, an id or the kind of a door", () => {
    const all = after(start, { kind: "all", revealed: true });
    const text = JSON.stringify(publicDungeon(all));
    for (const leak of [
      "Cripta",
      "Entrada",
      "Osario",
      "oro",
      "note",
      "title",
      '"id"',
      "locked",
      "secret",
    ]) {
      expect(text).not.toContain(leak);
    }
  });

  test("a secret door is a wall until it is opened, and then a door like any other", () => {
    const uncovered = after(start, { kind: "all", revealed: true });
    expect(publicDungeon(uncovered).doors.map((d) => d.x)).toEqual([4]);
    expect(floor(uncovered).has("8,2")).toBe(false);

    const found = after(uncovered, door(1), door(1, false));
    expect(publicDungeon(found).doors).toEqual([
      { x: 4, y: 2, axis: "x", open: false },
      { x: 8, y: 2, axis: "x", open: false },
    ]);
  });

  test("opening a door shows both sides; closing it does not cover them again", () => {
    const open = after(start, door(0));
    expect(open.state.revealed).toEqual([0, 1]);
    expect(floor(open).has("6,2")).toBe(true);
    expect(floor(open).has("9,1")).toBe(false);
    const closed = after(open, door(0, false));
    expect(closed.state.revealed).toEqual([0, 1]);
  });

  test("a trap only shows once revealed, and only in sight", () => {
    const trap: DungeonChange = { kind: "trap", trapId: 0, revealed: true };
    expect(publicDungeon(after(start, trap)).traps).toEqual([]);
    expect(publicDungeon(after(start, area(1))).traps).toEqual([]);
    expect(publicDungeon(after(start, area(1), trap)).traps).toEqual([
      { x: 6, y: 1 },
    ]);
  });

  test("covering everything starts over", () => {
    const state = after(start, door(0), door(1), {
      kind: "all",
      revealed: false,
    }).state;
    expect(state).toEqual({ revealed: [], open: [], found: [], traps: [] });
  });

  test("what the dungeon has not changes nothing", () => {
    for (const change of [
      area(9),
      door(9),
      { kind: "trap", trapId: 9, revealed: true } as const,
    ]) {
      expect(applyDungeonChange(data, start.state, change)).toBeNull();
    }
  });

  test("a way that goes on into the dark is left open in the wall", () => {
    const joined: Dungeon = {
      ...data,
      areas: [
        { id: 0, kind: "room", rects: [[1, 1, 3, 3]] },
        { id: 1, kind: "corridor", rects: [[4, 2, 3, 1]] },
      ],
      doors: [],
      stairs: [],
      traps: [],
      props: [],
    };
    const view = publicDungeon({
      data: joined,
      state: initialDungeonState(joined),
    });
    expect(view.openings).toEqual([{ x: 3, y: 2, side: "e" }]);
  });
});

/** The centre of a cell, as the top left corner of a token one cell wide. */
const on = (x: number, y: number) => ({
  x: x * DUNGEON_CELL,
  y: y * DUNGEON_CELL,
  width: DUNGEON_CELL,
  height: DUNGEON_CELL,
});

function scene(dungeon: GmDungeon): BoardScene {
  const token = (id: string, x: number, y: number) => ({
    id,
    ...on(x, y),
    name: `token ${id}`,
    color: "#000000",
    hidden: false,
    characterId: null,
    assetId: null,
  });
  const line = (id: string, x: number) => ({
    id,
    data: {
      kind: "line" as const,
      from: [x * DUNGEON_CELL + 1, 101] as [number, number],
      to: [x * DUNGEON_CELL + 9, 109] as [number, number],
    },
    color: "#000000",
    thickness: 2,
    hidden: false,
  });
  return {
    id: "scene-1",
    roomId: "room-1",
    name: "Cripta",
    mapAssetId: null,
    viewRect: null,
    gridSize: DUNGEON_CELL,
    gridOffsetX: 0,
    gridOffsetY: 0,
    gridVisible: true,
    revision: 1,
    tokens: [token("near", 2, 2), token("far", 6, 2)],
    drawings: [line("here", 2), line("there", 6)],
    dungeon,
  };
}

describe("a scene with a dungeon", () => {
  test("tokens and drawings in the dark do not reach the table", () => {
    const view = sceneSnapshot(scene(start), "player", 0);
    expect(PublicBoardEventSchema.safeParse(view).success).toBe(true);
    expect(view.scene.tokens.map((t) => t.id)).toEqual(["near"]);
    expect(view.scene.drawings.map((d) => d.id)).toEqual(["here"]);
    expect(JSON.stringify(view)).not.toContain("far");
    expect(tokenInSight(start, scene(start).tokens[1]!)).toBe(false);
  });

  test("the game master gets the whole dungeon", () => {
    const view = sceneSnapshot(scene(start), "gm", 0);
    expect(GmBoardEventSchema.safeParse(view).success).toBe(true);
    expect(view.scene.dungeon).toEqual(start);
    expect(view.scene.tokens).toHaveLength(2);
  });

  test("revealing a room sends the new floor and what stands in it; covering takes it back", () => {
    const before = scene(start);
    const open = scene(after(start, door(0)));
    const shown = diffScene(before, open, INITIAL_AUDIENCE_SEQ, {
      shown: true,
    });
    expect(shown.messages.display.map((e) => e.type)).toEqual([
      "scene.updated",
      "token.created",
      "drawing.created",
    ]);
    for (const event of shown.messages.display) {
      expect(PublicBoardEventSchema.safeParse(event).success).toBe(true);
    }

    const covered = diffScene(open, before, shown.seq, { shown: true });
    expect(covered.messages.display.map((e) => e.type)).toEqual([
      "scene.updated",
      "token.removed",
      "drawing.removed",
    ]);
  });

  test("what changes only for the game master sends the table nothing", () => {
    const armed = scene(
      after(start, { kind: "trap", trapId: 0, revealed: true }),
    );
    const change = diffScene(scene(start), armed, INITIAL_AUDIENCE_SEQ, {
      shown: true,
    });
    expect(change.messages.gm.map((e) => e.type)).toEqual(["scene.updated"]);
    expect(change.messages.player).toEqual([]);
    expect(change.messages.display).toEqual([]);
  });
});
