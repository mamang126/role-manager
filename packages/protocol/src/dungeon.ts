import { z } from "zod";

/*
 * A generated dungeon on the board (D-84). It is a grid of cells: rooms and corridors are
 * areas, doors stand on a cell of their own between two areas. The game master holds the
 * whole dungeon; players and displays only ever get `PublicDungeon`, built in `core` from
 * what has been revealed.
 */

/** Side of a cell, in map units. It is also the size of the grid of the scene. */
export const DUNGEON_CELL = 50;
export const DUNGEON_MAX_SIDE = 80;
export const DUNGEON_MAX_AREAS = 150;
export const DUNGEON_MAX_DOORS = 300;
export const DUNGEON_MAX_TRAPS = 60;
export const DUNGEON_MAX_PROPS = 400;
const MAX_RECTS_PER_AREA = 40;

const position = z
  .number()
  .int()
  .min(0)
  .max(DUNGEON_MAX_SIDE - 1);
const span = z.number().int().min(1).max(DUNGEON_MAX_SIDE);
const itemId = z.number().int().min(0).max(999);
const cell = { x: position, y: position };

/** `[x, y, width, height]` in cells. */
export const CellRectSchema = z.tuple([position, position, span, span]);
export type CellRect = z.infer<typeof CellRectSchema>;

/** The way one walks through it: along `x` or along `y`. */
const axis = z.enum(["x", "y"]);

export const DungeonAreaSchema = z.strictObject({
  id: itemId,
  kind: z.enum(["room", "corridor"]),
  rects: z.array(CellRectSchema).min(1).max(MAX_RECTS_PER_AREA),
  /** Rooms only: the number on the game master's map. */
  number: z.number().int().min(1).max(999).optional(),
  /** For the game master alone. */
  title: z.string().max(80).optional(),
  note: z.string().max(700).optional(),
});

export const DungeonDoorSchema = z.strictObject({
  id: itemId,
  ...cell,
  axis,
  kind: z.enum(["door", "locked", "secret"]),
});

export const DungeonStairsSchema = z.strictObject({
  ...cell,
  axis,
  down: z.boolean(),
});

export const DungeonTrapSchema = z.strictObject({ id: itemId, ...cell });

export const DUNGEON_PROPS = [
  "chest",
  "sarcophagus",
  "altar",
  "table",
  "barrel",
  "pillar",
  "rubble",
  "statue",
  "bed",
  "well",
] as const;
export const DungeonPropSchema = z.strictObject({
  ...cell,
  kind: z.enum(DUNGEON_PROPS),
});

const dungeonShape = z.strictObject({
  name: z.string().trim().min(1).max(100),
  width: span,
  height: span,
  areas: z.array(DungeonAreaSchema).min(1).max(DUNGEON_MAX_AREAS),
  doors: z.array(DungeonDoorSchema).max(DUNGEON_MAX_DOORS),
  stairs: z.array(DungeonStairsSchema).max(8),
  traps: z.array(DungeonTrapSchema).max(DUNGEON_MAX_TRAPS),
  props: z.array(DungeonPropSchema).max(DUNGEON_MAX_PROPS),
});

const distinct = (items: { id: number }[]) =>
  new Set(items.map((i) => i.id)).size === items.length;

export const DungeonSchema = dungeonShape.refine(
  (d) =>
    distinct(d.areas) &&
    distinct(d.doors) &&
    distinct(d.traps) &&
    d.areas.every((a) =>
      a.rects.every(([x, y, w, h]) => x + w <= d.width && y + h <= d.height),
    ) &&
    [...d.doors, ...d.stairs, ...d.traps, ...d.props].every(
      (i) => i.x < d.width && i.y < d.height,
    ),
  "Ids must be unique and everything must be inside the dungeon",
);

/** What the game master has uncovered so far. */
export const DungeonStateSchema = z.strictObject({
  revealed: z.array(itemId).max(DUNGEON_MAX_AREAS),
  open: z.array(itemId).max(DUNGEON_MAX_DOORS),
  /** Secret doors that were opened once: from then on the table knows them. */
  found: z.array(itemId).max(DUNGEON_MAX_DOORS),
  traps: z.array(itemId).max(DUNGEON_MAX_TRAPS),
});

export const GmDungeonSchema = z.strictObject({
  data: DungeonSchema,
  state: DungeonStateSchema,
});

/**
 * What players and displays get: only the cells in sight and what stands on them. No ids,
 * names, notes or kinds of door.
 */
export const PublicDungeonSchema = z.strictObject({
  width: span,
  height: span,
  floor: z.array(CellRectSchema).max(DUNGEON_MAX_SIDE * DUNGEON_MAX_SIDE),
  doors: z
    .array(z.strictObject({ ...cell, axis, open: z.boolean() }))
    .max(DUNGEON_MAX_DOORS),
  /** Sides of a cell where the way goes on into the dark. */
  openings: z
    .array(z.strictObject({ ...cell, side: z.enum(["n", "s", "e", "w"]) }))
    .max(2000),
  stairs: z.array(DungeonStairsSchema).max(8),
  traps: z.array(z.strictObject(cell)).max(DUNGEON_MAX_TRAPS),
  props: z.array(DungeonPropSchema).max(DUNGEON_MAX_PROPS),
});

/** One thing the game master uncovers or covers. Saying it twice changes nothing. */
export const DungeonChangeSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("area"),
    areaId: itemId,
    revealed: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal("door"),
    doorId: itemId,
    open: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal("trap"),
    trapId: itemId,
    revealed: z.boolean(),
  }),
  z.strictObject({ kind: z.literal("all"), revealed: z.boolean() }),
]);

export type Dungeon = z.infer<typeof DungeonSchema>;
export type DungeonArea = z.infer<typeof DungeonAreaSchema>;
export type DungeonDoor = z.infer<typeof DungeonDoorSchema>;
export type DungeonProp = z.infer<typeof DungeonPropSchema>;
export type DungeonState = z.infer<typeof DungeonStateSchema>;
export type DungeonChange = z.infer<typeof DungeonChangeSchema>;
export type GmDungeon = z.infer<typeof GmDungeonSchema>;
export type PublicDungeon = z.infer<typeof PublicDungeonSchema>;
