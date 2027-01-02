import { and, asc, count, eq, max, sql } from "drizzle-orm";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { z } from "zod";
import { SceneAssetError, SceneLimitError, SceneParentError } from "./errors";
import { jsonValueSchema } from "./json";
import * as schema from "./schema";
import { asset, character, drawing, scene, token } from "./schema";

/** Most tokens and drawings one scene can hold, so its tables cannot grow without end. */
export const MAX_TOKENS_PER_SCENE = 500;
export const MAX_DRAWINGS_PER_SCENE = 2000;
/** Most scenes one room can hold. Same as `BOARD_MAX_SCENES` in `protocol`. */
export const MAX_SCENES_PER_ROOM = 50;
/** Most points in one freehand stroke. */
export const MAX_STROKE_POINTS = 5000;

const num = z.number().finite();
const positive = num.positive();
const name = z.string().trim().min(1).max(100);
const color = z.string().trim().min(1).max(32);

const point = z.tuple([num, num]);

const gifData = z.object({
  kind: z.literal("gif"),
  gifId: z.string().regex(/^[A-Za-z0-9]{1,64}$/),
  x: num,
  y: num,
  width: positive,
  height: positive,
});

/** What a drawing stores, by kind. Everything is in map units. */
export const drawingDataSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("stroke"),
    points: z.array(point).min(2).max(MAX_STROKE_POINTS),
  }),
  z.object({
    kind: z.literal("line"),
    from: point,
    to: point,
  }),
  z.object({
    kind: z.literal("arrow"),
    from: point,
    to: point,
  }),
  z.object({
    kind: z.literal("rectangle"),
    x: num,
    y: num,
    width: positive,
    height: positive,
  }),
  z.object({
    kind: z.literal("circle"),
    x: num,
    y: num,
    radius: positive,
  }),
  gifData,
]);

export type DrawingKind =
  "stroke" | "line" | "arrow" | "rectangle" | "circle" | "gif";
export type DrawingData = z.infer<typeof drawingDataSchema>;

/** Smallest side of the zone the screen shows, in map units. Same as `BOARD_MIN_VIEW_SIZE`. */
export const MIN_VIEW_SIZE = 8;
/** Largest coordinate or size of that zone. Same as `BOARD_MAX_COORDINATE`. */
const MAX_VIEW_COORDINATE = 1_000_000;

/** The zone of the map the screen shows, in map units. */
export const viewRectSchema = z.object({
  x: num.min(-MAX_VIEW_COORDINATE).max(MAX_VIEW_COORDINATE),
  y: num.min(-MAX_VIEW_COORDINATE).max(MAX_VIEW_COORDINATE),
  width: num.min(MIN_VIEW_SIZE).max(MAX_VIEW_COORDINATE),
  height: num.min(MIN_VIEW_SIZE).max(MAX_VIEW_COORDINATE),
});
export type ViewRect = z.infer<typeof viewRectSchema>;

const sceneFieldsSchema = z.object({
  name,
  mapAssetId: z.string().min(1).nullable(),
  gridSize: positive,
  gridOffsetX: num,
  gridOffsetY: num,
  gridVisible: z.boolean(),
  /** `null`: the whole map. */
  viewRect: viewRectSchema.nullable(),
  /** The server validates its shape; here it only has to be JSON. */
  dungeon: jsonValueSchema.nullable(),
  dungeonState: jsonValueSchema.nullable(),
  places: jsonValueSchema.nullable(),
});

const newSceneSchema = sceneFieldsSchema
  .extend({
    /** Only when creating: a scene does not move to another parent. */
    parentId: z.string().min(1).nullable(),
    parentPlaceId: z.number().int().min(0).nullable(),
  })
  .partial({
    places: true,
    parentId: true,
    parentPlaceId: true,
    mapAssetId: true,
    gridSize: true,
    gridOffsetX: true,
    gridOffsetY: true,
    gridVisible: true,
    viewRect: true,
    dungeon: true,
    dungeonState: true,
  });
const sceneChangesSchema = sceneFieldsSchema
  .partial()
  .extend({ position: z.number().int().min(0).optional() });

const tokenFieldsSchema = z.object({
  x: num,
  y: num,
  width: positive,
  height: positive,
  name,
  color,
  hidden: z.boolean(),
  characterId: z.string().min(1).nullable(),
  assetId: z.string().min(1).nullable(),
  monsterId: z.string().min(1).max(100).nullable(),
});
const newTokenSchema = tokenFieldsSchema.partial({
  hidden: true,
  characterId: true,
  assetId: true,
  monsterId: true,
});
// Which creature a piece stands for is set when it is placed and never changes.
const tokenChangesSchema = tokenFieldsSchema
  .omit({ monsterId: true })
  .partial();

const newDrawingSchema = z.object({
  data: drawingDataSchema,
  color,
  thickness: positive,
  hidden: z.boolean().optional(),
});
const drawingChangesSchema = z.object({
  /** Where a GIF goes and how big it is. */
  data: gifData.optional(),
  color: color.optional(),
  thickness: positive.optional(),
  hidden: z.boolean().optional(),
});

export type NewScene = z.input<typeof newSceneSchema>;
export type SceneChanges = z.input<typeof sceneChangesSchema>;
export type NewToken = z.input<typeof newTokenSchema>;
export type TokenChanges = z.input<typeof tokenChangesSchema>;
export type NewDrawing = z.input<typeof newDrawingSchema>;
export type DrawingChanges = z.input<typeof drawingChangesSchema>;

export interface SceneRecord {
  id: string;
  roomId: string;
  name: string;
  position: number;
  mapAssetId: string | null;
  gridSize: number;
  gridOffsetX: number;
  gridOffsetY: number;
  gridVisible: boolean;
  /** The zone the screen shows; all four are null for the whole map. */
  viewX: number | null;
  viewY: number | null;
  viewWidth: number | null;
  viewHeight: number | null;
  /** JSON, or `null` on a scene that is not a dungeon. */
  dungeon: string | null;
  dungeonState: string | null;
  /** JSON, or `null` on a scene without marked places. */
  places: string | null;
  /** The scene this one hangs from, in the same room, and the place of it. */
  parentId: string | null;
  parentPlaceId: number | null;
  revision: number;
  /** On the table. At most one scene per room. */
  shown: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface TokenRecord {
  id: string;
  sceneId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  name: string;
  color: string;
  hidden: boolean;
  characterId: string | null;
  assetId: string | null;
  monsterId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface DrawingRecord {
  id: string;
  sceneId: string;
  data: DrawingData;
  color: string;
  thickness: number;
  hidden: boolean;
  createdAt: number;
}

/** The zone of a scene the screen shows, or `null` for the whole map. */
export function sceneViewRect(
  record: Pick<SceneRecord, "viewX" | "viewY" | "viewWidth" | "viewHeight">,
): ViewRect | null {
  const { viewX: x, viewY: y, viewWidth: width, viewHeight: height } = record;
  if (x === null || y === null || width === null || height === null) {
    return null;
  }
  return { x, y, width, height };
}

/** Why a change to a scene was not written. Nothing is written in any of these cases. */
export type SceneFailure =
  | "not_found"
  | "conflict"
  | "limit"
  /** The map or portrait asset does not exist or belongs to another room. */
  | "invalid_asset"
  /** The character does not exist or belongs to another room. */
  | "invalid_character"
  /** The zone is not inside the map. */
  | "invalid_zone";

/** `revision` is the scene revision after the change. */
export type SceneChangeResult<T = object> =
  ({ ok: true; revision: number } & T) | { ok: false; reason: SceneFailure };

export interface ScenesRepository {
  /**
   * Throws `SceneLimitError` if the room already has `MAX_SCENES_PER_ROOM`, and
   * `SceneParentError` if the parent is not a scene of the room.
   */
  create(roomId: string, input: NewScene): Promise<SceneRecord>;
  /**
   * Copies a scene, tokens and drawings included, under new ids. The copy goes last, is not
   * shown and starts at revision 1. Fails with `limit` if the room is full.
   */
  duplicate(
    sceneId: string,
    expectedRevision: number,
    name?: string,
  ): Promise<SceneChangeResult<{ scene: SceneRecord }>>;
  /**
   * Sets the order of the room's scenes, all in one transaction. `sceneIds` must name every
   * scene of the room exactly once; otherwise `conflict` and nothing changes. The revision
   * of the scenes does not move.
   */
  reorder(
    roomId: string,
    sceneIds: readonly string[],
  ): Promise<SceneChangeResult<{ scenes: SceneRecord[] }>>;
  /** Deletes the scene with its tokens and drawings, if its revision is `expectedRevision`. */
  remove(sceneId: string, expectedRevision: number): Promise<SceneChangeResult>;
  get(id: string): Promise<SceneRecord | undefined>;
  /** In display order. */
  listByRoom(roomId: string): Promise<SceneRecord[]>;
  /** Tokens and drawings of a scene, oldest first. */
  listTokens(sceneId: string): Promise<TokenRecord[]>;
  listDrawings(sceneId: string): Promise<DrawingRecord[]>;
  /** Every change below writes only if `expectedRevision` is the stored one. */
  update(
    sceneId: string,
    expectedRevision: number,
    changes: SceneChanges,
  ): Promise<SceneChangeResult<{ scene: SceneRecord }>>;
  addToken(
    sceneId: string,
    expectedRevision: number,
    input: NewToken,
  ): Promise<SceneChangeResult<{ token: TokenRecord }>>;
  updateToken(
    sceneId: string,
    tokenId: string,
    expectedRevision: number,
    changes: TokenChanges,
  ): Promise<SceneChangeResult<{ token: TokenRecord }>>;
  removeToken(
    sceneId: string,
    tokenId: string,
    expectedRevision: number,
  ): Promise<SceneChangeResult>;
  addDrawing(
    sceneId: string,
    expectedRevision: number,
    input: NewDrawing,
  ): Promise<SceneChangeResult<{ drawing: DrawingRecord }>>;
  updateDrawing(
    sceneId: string,
    drawingId: string,
    expectedRevision: number,
    changes: DrawingChanges,
  ): Promise<SceneChangeResult<{ drawing: DrawingRecord }>>;
  removeDrawing(
    sceneId: string,
    drawingId: string,
    expectedRevision: number,
  ): Promise<SceneChangeResult>;
  /**
   * Puts `sceneId` on the table, or nothing with `null`. Only one scene of a room is shown.
   * Returns false, writing nothing, if the scene is not in `roomId`. The revision does not move.
   */
  show(roomId: string, sceneId: string | null): Promise<boolean>;
  /** The scene on the table, if any. */
  getShown(roomId: string): Promise<SceneRecord | undefined>;
  /** Deletes the scene with its tokens and drawings. */
  delete(sceneId: string): Promise<boolean>;
}

type Db = BunSQLiteDatabase<typeof schema>;
type Tx = Pick<Db, "select" | "insert" | "update" | "delete">;
type SceneRow = typeof scene.$inferSelect;
type TokenRow = typeof token.$inferSelect;
type DrawingRow = typeof drawing.$inferSelect;

const encodeJson = (value: unknown) =>
  value === null || value === undefined ? null : JSON.stringify(value);

function toDrawing(row: DrawingRow): DrawingRecord {
  const { kind, data, ...rest } = row;
  const parsed = drawingDataSchema.parse({ ...JSON.parse(data), kind });
  return { ...rest, data: parsed };
}

/** The JSON stored in the column: everything but `kind`, which has its own column. */
function encodeDrawing(data: DrawingData): string {
  const { kind: _kind, ...rest } = data;
  return JSON.stringify(rest);
}

export function createScenesRepository(db: Db): ScenesRepository {
  const findScene = (tx: Tx, id: string) =>
    tx.select().from(scene).where(eq(scene.id, id)).get();

  /** Deletes a scene; those that hung from it are left on their own. */
  const deleteScene = (tx: Tx, id: string) => {
    tx.update(scene)
      .set({ parentId: null, parentPlaceId: null })
      .where(eq(scene.parentId, id))
      .run();
    tx.delete(scene).where(eq(scene.id, id)).run();
  };

  const findShown = (tx: Tx, roomId: string) =>
    tx
      .select()
      .from(scene)
      .where(and(eq(scene.roomId, roomId), eq(scene.shown, true)))
      .get();

  /** Loads the scene and checks the revision. Runs inside the transaction. */
  const open = (tx: Tx, sceneId: string, expectedRevision: number) => {
    const current = findScene(tx, sceneId);
    if (!current) return { ok: false, reason: "not_found" } as const;
    if (current.revision !== expectedRevision) {
      return { ok: false, reason: "conflict" } as const;
    }
    return { ok: true, current } as const;
  };

  /** Bumps the revision. Called in the same transaction as the change it records. */
  const bump = (tx: Tx, current: SceneRow, fields: Partial<SceneRow> = {}) => {
    const next: SceneRow = {
      ...current,
      ...fields,
      revision: current.revision + 1,
      updatedAt: Date.now(),
    };
    tx.update(scene).set(next).where(eq(scene.id, current.id)).run();
    return next;
  };

  /** An asset is usable if it is in the same room as the scene. */
  const assetOk = (tx: Tx, roomId: string, assetId: string | null) =>
    assetId === null ||
    tx
      .select({ id: asset.id })
      .from(asset)
      .where(and(eq(asset.id, assetId), eq(asset.roomId, roomId)))
      .get() !== undefined;

  /** A token can only show a character of the same room; otherwise its name would leak. */
  const characterOk = (tx: Tx, roomId: string, characterId: string | null) =>
    characterId === null ||
    tx
      .select({ id: character.id })
      .from(character)
      .where(and(eq(character.id, characterId), eq(character.roomId, roomId)))
      .get() !== undefined;

  const findToken = (tx: Tx, sceneId: string, id: string) =>
    tx
      .select()
      .from(token)
      .where(and(eq(token.id, id), eq(token.sceneId, sceneId)))
      .get();

  const findDrawing = (tx: Tx, sceneId: string, id: string) =>
    tx
      .select()
      .from(drawing)
      .where(and(eq(drawing.id, id), eq(drawing.sceneId, sceneId)))
      .get();

  return {
    async create(roomId, input) {
      const fields = newSceneSchema.parse(input);
      return db.transaction((tx) => {
        if (!assetOk(tx, roomId, fields.mapAssetId ?? null)) {
          throw new SceneAssetError();
        }
        const total = tx
          .select({ n: count() })
          .from(scene)
          .where(eq(scene.roomId, roomId))
          .get();
        if ((total?.n ?? 0) >= MAX_SCENES_PER_ROOM) throw new SceneLimitError();
        const parentId = fields.parentId ?? null;
        if (parentId !== null && findScene(tx, parentId)?.roomId !== roomId) {
          throw new SceneParentError();
        }
        const last = tx
          .select({ value: max(scene.position) })
          .from(scene)
          .where(eq(scene.roomId, roomId))
          .get();
        const now = Date.now();
        const row: SceneRow = {
          id: crypto.randomUUID(),
          roomId,
          name: fields.name,
          position: (last?.value ?? -1) + 1,
          mapAssetId: fields.mapAssetId ?? null,
          gridSize: fields.gridSize ?? 1,
          gridOffsetX: fields.gridOffsetX ?? 0,
          gridOffsetY: fields.gridOffsetY ?? 0,
          gridVisible: fields.gridVisible ?? true,
          viewX: null,
          viewY: null,
          viewWidth: null,
          viewHeight: null,
          dungeon: encodeJson(fields.dungeon),
          dungeonState: encodeJson(fields.dungeonState),
          places: encodeJson(fields.places),
          parentId,
          parentPlaceId:
            parentId === null ? null : (fields.parentPlaceId ?? null),
          revision: 1,
          shown: false,
          createdAt: now,
          updatedAt: now,
        };
        tx.insert(scene).values(row).run();
        return row;
      });
    },

    async duplicate(sceneId, expectedRevision, name) {
      const copyName =
        name === undefined
          ? undefined
          : sceneFieldsSchema.shape.name.parse(name);
      return db.transaction((tx): SceneChangeResult<{ scene: SceneRecord }> => {
        const opened = open(tx, sceneId, expectedRevision);
        if (!opened.ok) return opened;
        const { current } = opened;
        const total = tx
          .select({ n: count() })
          .from(scene)
          .where(eq(scene.roomId, current.roomId))
          .get();
        if ((total?.n ?? 0) >= MAX_SCENES_PER_ROOM) {
          return { ok: false, reason: "limit" };
        }
        const last = tx
          .select({ value: max(scene.position) })
          .from(scene)
          .where(eq(scene.roomId, current.roomId))
          .get();
        const now = Date.now();
        const row: SceneRow = {
          ...current,
          id: crypto.randomUUID(),
          name: copyName ?? current.name,
          // The place keeps pointing at the original; the copy stays next to it.
          parentPlaceId: null,
          position: (last?.value ?? -1) + 1,
          revision: 1,
          shown: false,
          createdAt: now,
          updatedAt: now,
        };
        tx.insert(scene).values(row).run();
        // Same order as the original: insertion order is what the listings use.
        const tokens = tx
          .select()
          .from(token)
          .where(eq(token.sceneId, sceneId))
          .orderBy(asc(token.createdAt), sql`rowid`)
          .all();
        for (const old of tokens) {
          tx.insert(token)
            .values({
              ...old,
              id: crypto.randomUUID(),
              sceneId: row.id,
              createdAt: now,
              updatedAt: now,
            })
            .run();
        }
        const drawings = tx
          .select()
          .from(drawing)
          .where(eq(drawing.sceneId, sceneId))
          .orderBy(asc(drawing.createdAt), sql`rowid`)
          .all();
        for (const old of drawings) {
          tx.insert(drawing)
            .values({
              ...old,
              id: crypto.randomUUID(),
              sceneId: row.id,
              createdAt: now,
            })
            .run();
        }
        return { ok: true, revision: row.revision, scene: row };
      });
    },

    async reorder(roomId, sceneIds) {
      return db.transaction(
        (tx): SceneChangeResult<{ scenes: SceneRecord[] }> => {
          const current = tx
            .select()
            .from(scene)
            .where(eq(scene.roomId, roomId))
            .all();
          const wanted = new Set(sceneIds);
          if (
            wanted.size !== sceneIds.length ||
            wanted.size !== current.length ||
            current.some((s) => !wanted.has(s.id))
          ) {
            return { ok: false, reason: "conflict" };
          }
          sceneIds.forEach((id, position) => {
            tx.update(scene).set({ position }).where(eq(scene.id, id)).run();
          });
          const scenes = tx
            .select()
            .from(scene)
            .where(eq(scene.roomId, roomId))
            .orderBy(asc(scene.position))
            .all();
          return { ok: true, revision: 0, scenes };
        },
      );
    },

    async remove(sceneId, expectedRevision) {
      return db.transaction((tx): SceneChangeResult => {
        const opened = open(tx, sceneId, expectedRevision);
        if (!opened.ok) return opened;
        deleteScene(tx, sceneId);
        return { ok: true, revision: opened.current.revision };
      });
    },

    async get(id) {
      return findScene(db, id);
    },

    async listByRoom(roomId) {
      return db
        .select()
        .from(scene)
        .where(eq(scene.roomId, roomId))
        .orderBy(asc(scene.position), asc(scene.createdAt))
        .all();
    },

    async listTokens(sceneId) {
      return (
        db
          .select()
          .from(token)
          .where(eq(token.sceneId, sceneId))
          // rowid is insertion order; ids are random and two rows can share a millisecond.
          .orderBy(asc(token.createdAt), sql`rowid`)
          .all()
      );
    },

    async listDrawings(sceneId) {
      return db
        .select()
        .from(drawing)
        .where(eq(drawing.sceneId, sceneId))
        .orderBy(asc(drawing.createdAt), sql`rowid`)
        .all()
        .map(toDrawing);
    },

    async update(sceneId, expectedRevision, changes) {
      const fields = sceneChangesSchema.parse(changes);
      return db.transaction((tx): SceneChangeResult<{ scene: SceneRecord }> => {
        const opened = open(tx, sceneId, expectedRevision);
        if (!opened.ok) return opened;
        const { current } = opened;
        if (
          fields.mapAssetId !== undefined &&
          !assetOk(tx, current.roomId, fields.mapAssetId)
        ) {
          return { ok: false, reason: "invalid_asset" };
        }
        const { viewRect, dungeon, dungeonState, places, ...rest } = fields;
        if (viewRect !== undefined && viewRect !== null) {
          // With a map, the zone must lie inside it. The map of this same change counts.
          const mapId =
            fields.mapAssetId !== undefined
              ? fields.mapAssetId
              : current.mapAssetId;
          const map =
            mapId === null
              ? undefined
              : tx
                  .select({ width: asset.width, height: asset.height })
                  .from(asset)
                  .where(eq(asset.id, mapId))
                  .get();
          if (
            map &&
            (viewRect.x < 0 ||
              viewRect.y < 0 ||
              viewRect.x + viewRect.width > map.width ||
              viewRect.y + viewRect.height > map.height)
          ) {
            return { ok: false, reason: "invalid_zone" };
          }
        }
        // `undefined` must not overwrite a stored value.
        const defined: Partial<SceneRow> = Object.fromEntries(
          Object.entries(rest).filter(([, v]) => v !== undefined),
        );
        if (dungeon !== undefined) defined.dungeon = encodeJson(dungeon);
        if (dungeonState !== undefined) {
          defined.dungeonState = encodeJson(dungeonState);
        }
        if (places !== undefined) defined.places = encodeJson(places);
        if (viewRect !== undefined) {
          defined.viewX = viewRect?.x ?? null;
          defined.viewY = viewRect?.y ?? null;
          defined.viewWidth = viewRect?.width ?? null;
          defined.viewHeight = viewRect?.height ?? null;
        }
        const next = bump(tx, current, defined);
        return { ok: true, revision: next.revision, scene: next };
      });
    },

    async addToken(sceneId, expectedRevision, input) {
      const fields = newTokenSchema.parse(input);
      return db.transaction((tx): SceneChangeResult<{ token: TokenRecord }> => {
        const opened = open(tx, sceneId, expectedRevision);
        if (!opened.ok) return opened;
        const { current } = opened;
        const total = tx
          .select({ n: count() })
          .from(token)
          .where(eq(token.sceneId, sceneId))
          .get();
        if ((total?.n ?? 0) >= MAX_TOKENS_PER_SCENE) {
          return { ok: false, reason: "limit" };
        }
        if (!assetOk(tx, current.roomId, fields.assetId ?? null)) {
          return { ok: false, reason: "invalid_asset" };
        }
        if (!characterOk(tx, current.roomId, fields.characterId ?? null)) {
          return { ok: false, reason: "invalid_character" };
        }
        const now = Date.now();
        const row: TokenRow = {
          id: crypto.randomUUID(),
          sceneId,
          x: fields.x,
          y: fields.y,
          width: fields.width,
          height: fields.height,
          name: fields.name,
          color: fields.color,
          hidden: fields.hidden ?? false,
          characterId: fields.characterId ?? null,
          assetId: fields.assetId ?? null,
          monsterId: fields.monsterId ?? null,
          createdAt: now,
          updatedAt: now,
        };
        tx.insert(token).values(row).run();
        const next = bump(tx, current);
        return { ok: true, revision: next.revision, token: row };
      });
    },

    async updateToken(sceneId, tokenId, expectedRevision, changes) {
      const fields = tokenChangesSchema.parse(changes);
      return db.transaction((tx): SceneChangeResult<{ token: TokenRecord }> => {
        const opened = open(tx, sceneId, expectedRevision);
        if (!opened.ok) return opened;
        const { current } = opened;
        const existing = findToken(tx, sceneId, tokenId);
        if (!existing) return { ok: false, reason: "not_found" };
        if (
          fields.assetId !== undefined &&
          !assetOk(tx, current.roomId, fields.assetId)
        ) {
          return { ok: false, reason: "invalid_asset" };
        }
        if (
          fields.characterId !== undefined &&
          !characterOk(tx, current.roomId, fields.characterId)
        ) {
          return { ok: false, reason: "invalid_character" };
        }
        const defined = Object.fromEntries(
          Object.entries(fields).filter(([, v]) => v !== undefined),
        );
        const row: TokenRow = {
          ...existing,
          ...defined,
          updatedAt: Date.now(),
        };
        tx.update(token).set(row).where(eq(token.id, tokenId)).run();
        const next = bump(tx, current);
        return { ok: true, revision: next.revision, token: row };
      });
    },

    async removeToken(sceneId, tokenId, expectedRevision) {
      return db.transaction((tx): SceneChangeResult => {
        const opened = open(tx, sceneId, expectedRevision);
        if (!opened.ok) return opened;
        if (!findToken(tx, sceneId, tokenId)) {
          return { ok: false, reason: "not_found" };
        }
        tx.delete(token).where(eq(token.id, tokenId)).run();
        const next = bump(tx, opened.current);
        return { ok: true, revision: next.revision };
      });
    },

    async addDrawing(sceneId, expectedRevision, input) {
      const fields = newDrawingSchema.parse(input);
      return db.transaction(
        (tx): SceneChangeResult<{ drawing: DrawingRecord }> => {
          const opened = open(tx, sceneId, expectedRevision);
          if (!opened.ok) return opened;
          const total = tx
            .select({ n: count() })
            .from(drawing)
            .where(eq(drawing.sceneId, sceneId))
            .get();
          if ((total?.n ?? 0) >= MAX_DRAWINGS_PER_SCENE) {
            return { ok: false, reason: "limit" };
          }
          const row: DrawingRow = {
            id: crypto.randomUUID(),
            sceneId,
            kind: fields.data.kind,
            data: encodeDrawing(fields.data),
            color: fields.color,
            thickness: fields.thickness,
            hidden: fields.hidden ?? false,
            createdAt: Date.now(),
          };
          tx.insert(drawing).values(row).run();
          const next = bump(tx, opened.current);
          return { ok: true, revision: next.revision, drawing: toDrawing(row) };
        },
      );
    },

    async updateDrawing(sceneId, drawingId, expectedRevision, changes) {
      const fields = drawingChangesSchema.parse(changes);
      return db.transaction(
        (tx): SceneChangeResult<{ drawing: DrawingRecord }> => {
          const opened = open(tx, sceneId, expectedRevision);
          if (!opened.ok) return opened;
          const existing = findDrawing(tx, sceneId, drawingId);
          if (!existing) return { ok: false, reason: "not_found" };
          const { data, ...rest } = fields;
          // Only a GIF moves, and it stays the same GIF.
          if (data) {
            const before = toDrawing(existing).data;
            if (before.kind !== "gif" || before.gifId !== data.gifId) {
              return { ok: false, reason: "not_found" };
            }
          }
          const defined = Object.fromEntries(
            Object.entries(rest).filter(([, v]) => v !== undefined),
          );
          const row: DrawingRow = {
            ...existing,
            ...defined,
            ...(data ? { data: encodeDrawing(data) } : {}),
          };
          tx.update(drawing).set(row).where(eq(drawing.id, drawingId)).run();
          const next = bump(tx, opened.current);
          return { ok: true, revision: next.revision, drawing: toDrawing(row) };
        },
      );
    },

    async removeDrawing(sceneId, drawingId, expectedRevision) {
      return db.transaction((tx): SceneChangeResult => {
        const opened = open(tx, sceneId, expectedRevision);
        if (!opened.ok) return opened;
        if (!findDrawing(tx, sceneId, drawingId)) {
          return { ok: false, reason: "not_found" };
        }
        tx.delete(drawing).where(eq(drawing.id, drawingId)).run();
        const next = bump(tx, opened.current);
        return { ok: true, revision: next.revision };
      });
    },

    async show(roomId, sceneId) {
      return db.transaction((tx) => {
        if (sceneId !== null) {
          const target = findScene(tx, sceneId);
          if (!target || target.roomId !== roomId) return false;
        }
        tx.update(scene)
          .set({ shown: false })
          .where(and(eq(scene.roomId, roomId), eq(scene.shown, true)))
          .run();
        if (sceneId !== null) {
          tx.update(scene)
            .set({ shown: true })
            .where(eq(scene.id, sceneId))
            .run();
        }
        return true;
      });
    },

    async getShown(roomId) {
      return findShown(db, roomId);
    },

    async delete(sceneId) {
      return db.transaction((tx) => {
        if (!findScene(tx, sceneId)) return false;
        deleteScene(tx, sceneId);
        return true;
      });
    },
  };
}
