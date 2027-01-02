import { z } from "zod";
import {
  DungeonChangeSchema,
  DungeonSchema,
  GmDungeonSchema,
  PublicDungeonSchema,
} from "./dungeon";
import { MapPlaceIdSchema, MapPlaceSchema, MapPlacesSchema } from "./places";

/*
 * The board over the live channel (D-64). Clients send intents; the server answers with
 * events already filtered for each audience, built in `core`. There are two shapes of
 * every element: the game master's, with everything, and the public one that players
 * and displays get. Public shapes are strict: an extra key, such as `hidden` or
 * `characterId`, fails validation.
 *
 * Limits mirror `packages/db/src/scenes-repository.ts`; keep them in step.
 */

/** Most points in one freehand stroke. Same as `MAX_STROKE_POINTS` in `db`. */
export const BOARD_MAX_STROKE_POINTS = 5000;
/** Most scenes one room can have. Same as `MAX_SCENES_PER_ROOM` in `db`. */
export const BOARD_MAX_SCENES = 50;
/** Most tokens one scene can hold. Same as `MAX_TOKENS_PER_SCENE` in `db`. */
export const BOARD_MAX_TOKENS = 500;
/** Most drawings one scene can hold. Same as `MAX_DRAWINGS_PER_SCENE` in `db`. */
export const BOARD_MAX_DRAWINGS = 2000;
/** Largest coordinate or size, in map units, that the board accepts. */
export const BOARD_MAX_COORDINATE = 1_000_000;
/** Smallest width or height of the zone of the map the screen shows, in map units. */
export const BOARD_MIN_VIEW_SIZE = 8;

const id = z.string().min(1).max(100);
const roomId = id;
const sceneId = id;
const coordinate = z
  .number()
  .finite()
  .min(-BOARD_MAX_COORDINATE)
  .max(BOARD_MAX_COORDINATE);
const size = z.number().finite().positive().max(BOARD_MAX_COORDINATE);
const tokenName = z.string().trim().min(1).max(100);
const sceneName = z.string().trim().min(1).max(100);
const color = z.string().trim().min(1).max(32);
/** Number of the change, counted separately for each audience. */
const seq = z.number().int().min(0);

const point = z.tuple([coordinate, coordinate]);

/**
 * A GIF of GIPHY placed on the board. Only its id is kept: GIPHY does not allow storing
 * its media or their addresses, so each screen asks for them when it shows it (D-80).
 */
const gifData = z.strictObject({
  kind: z.literal("gif"),
  gifId: z.string().regex(/^[A-Za-z0-9]{1,64}$/),
  x: coordinate,
  y: coordinate,
  width: size,
  height: size,
});

/** What a drawing holds, by kind. Everything is in map units. */
export const DrawingDataSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("stroke"),
    points: z.array(point).min(2).max(BOARD_MAX_STROKE_POINTS),
  }),
  z.strictObject({ kind: z.literal("line"), from: point, to: point }),
  z.strictObject({ kind: z.literal("arrow"), from: point, to: point }),
  z.strictObject({
    kind: z.literal("rectangle"),
    x: coordinate,
    y: coordinate,
    width: size,
    height: size,
  }),
  z.strictObject({
    kind: z.literal("circle"),
    x: coordinate,
    y: coordinate,
    radius: size,
  }),
  gifData,
]);
export type DrawingData = z.infer<typeof DrawingDataSchema>;

// ---------------------------------------------------------------------------
// Elements as each audience sees them
// ---------------------------------------------------------------------------

const publicTokenShape = {
  id,
  x: coordinate,
  y: coordinate,
  width: size,
  height: size,
  name: tokenName,
  color,
  assetId: id.nullable(),
};

/** A token as players and displays see it. Hidden tokens are never sent. */
export const PublicTokenSchema = z.strictObject(publicTokenShape);
/** A token as the game master sees it. */
export const GmTokenSchema = z.strictObject({
  ...publicTokenShape,
  hidden: z.boolean(),
  characterId: id.nullable(),
  /** The bestiary creature the piece stands for (D-93). Never sent to the table. */
  monsterId: id.optional(),
});

const publicDrawingShape = {
  id,
  data: DrawingDataSchema,
  color,
  thickness: size,
};

/** A drawing as players and displays see it. Hidden drawings are never sent. */
export const PublicDrawingSchema = z.strictObject(publicDrawingShape);
/** A drawing as the game master sees it. */
export const GmDrawingSchema = z.strictObject({
  ...publicDrawingShape,
  hidden: z.boolean(),
});

/**
 * The part of the map the screen shows (F4-12), in map units (D-70). Part of what the
 * players and the screen already see of a scene; `null` shows the whole map.
 */
export const ViewRectSchema = z.strictObject({
  x: coordinate,
  y: coordinate,
  width: size.min(BOARD_MIN_VIEW_SIZE),
  height: size.min(BOARD_MIN_VIEW_SIZE),
});
export type ViewRect = z.infer<typeof ViewRectSchema>;

const publicSceneFieldsShape = {
  mapAssetId: id.nullable(),
  viewRect: ViewRectSchema.nullable(),
  gridSize: size,
  gridOffsetX: coordinate,
  gridOffsetY: coordinate,
  gridVisible: z.boolean(),
  /** Only on a dungeon; absent otherwise. */
  dungeon: PublicDungeonSchema.optional(),
};

/** What only the game master knows about a scene. */
const gmSceneOnlyShape = {
  dungeon: GmDungeonSchema.optional(),
  name: sceneName,
  /** The places marked on a kingdom map. */
  places: z.array(MapPlaceSchema).optional(),
  /** The scene this one hangs from, and the place of it that it is the map of. */
  parentId: sceneId.optional(),
  placeId: MapPlaceIdSchema.optional(),
};

/** Scene settings players and displays see: map and grid, no name, order or revision. */
export const PublicSceneFieldsSchema = z.strictObject(publicSceneFieldsShape);
export const GmSceneFieldsSchema = z.strictObject({
  ...publicSceneFieldsShape,
  ...gmSceneOnlyShape,
});

/** A whole scene for players and displays: only what is visible. */
export const PublicSceneSchema = z.strictObject({
  ...publicSceneFieldsShape,
  tokens: z.array(PublicTokenSchema),
  drawings: z.array(PublicDrawingSchema),
});
/** A whole scene for the game master, hidden elements and revision included. */
export const GmSceneSchema = z.strictObject({
  ...publicSceneFieldsShape,
  ...gmSceneOnlyShape,
  revision: z.number().int().min(0),
  tokens: z.array(GmTokenSchema),
  drawings: z.array(GmDrawingSchema),
});

export type PublicToken = z.infer<typeof PublicTokenSchema>;
export type GmToken = z.infer<typeof GmTokenSchema>;
export type PublicDrawing = z.infer<typeof PublicDrawingSchema>;
export type GmDrawing = z.infer<typeof GmDrawingSchema>;
export type PublicSceneFields = z.infer<typeof PublicSceneFieldsSchema>;
export type GmSceneFields = z.infer<typeof GmSceneFieldsSchema>;
export type PublicScene = z.infer<typeof PublicSceneSchema>;
export type GmScene = z.infer<typeof GmSceneSchema>;

// ---------------------------------------------------------------------------
// Intents: client to server
// ---------------------------------------------------------------------------

/**
 * Chosen by the client for each intent, so it can match the server's answer (accepted or
 * rejected) with the change it drew in advance.
 */
export const BoardRequestIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
/** The scene revision the client had when it decided; a stale one is rejected. */
const expectedRevision = z.number().int().min(0);

const intentBase = {
  roomId,
  sceneId,
  requestId: BoardRequestIdSchema,
  expectedRevision,
};

/** Keys that say where and which, not what changes. */
const intentKeys = [
  "type",
  "roomId",
  "sceneId",
  "tokenId",
  "drawingId",
  "requestId",
  "expectedRevision",
];

/** At least one change; an empty update is not an intent. */
const someChange = (value: object) =>
  Object.entries(value).some(
    ([key, v]) => !intentKeys.includes(key) && v !== undefined,
  );

export const TokenAddIntentSchema = z.strictObject({
  type: z.literal("token.add"),
  ...intentBase,
  x: coordinate,
  y: coordinate,
  width: size,
  height: size,
  name: tokenName,
  color,
  hidden: z.boolean().optional(),
  characterId: id.nullable().optional(),
  assetId: id.nullable().optional(),
  /** Only to put back a piece that already stood for a creature (undo). */
  monsterId: id.optional(),
});

/** Final position after a drag. Intermediate positions are not this message. */
export const TokenMoveIntentSchema = z.strictObject({
  type: z.literal("token.move"),
  ...intentBase,
  tokenId: id,
  x: coordinate,
  y: coordinate,
});

export const TokenUpdateIntentSchema = z
  .strictObject({
    type: z.literal("token.update"),
    ...intentBase,
    tokenId: id,
    width: size.optional(),
    height: size.optional(),
    name: tokenName.optional(),
    color: color.optional(),
    hidden: z.boolean().optional(),
    characterId: id.nullable().optional(),
    assetId: id.nullable().optional(),
  })
  .refine(someChange);

export const TokenRemoveIntentSchema = z.strictObject({
  type: z.literal("token.remove"),
  ...intentBase,
  tokenId: id,
});

export const DrawingAddIntentSchema = z.strictObject({
  type: z.literal("drawing.add"),
  ...intentBase,
  data: DrawingDataSchema,
  color,
  thickness: size,
  hidden: z.boolean().optional(),
});

export const DrawingUpdateIntentSchema = z
  .strictObject({
    type: z.literal("drawing.update"),
    ...intentBase,
    drawingId: id,
    /** Moving or resizing a GIF. The other drawings stay as they were made. */
    data: gifData.optional(),
    color: color.optional(),
    thickness: size.optional(),
    hidden: z.boolean().optional(),
  })
  .refine(someChange);

export const DrawingRemoveIntentSchema = z.strictObject({
  type: z.literal("drawing.remove"),
  ...intentBase,
  drawingId: id,
});

/** Grid and map of a scene. */
export const SceneUpdateIntentSchema = z
  .strictObject({
    type: z.literal("scene.update"),
    ...intentBase,
    mapAssetId: id.nullable().optional(),
    gridSize: size.optional(),
    gridOffsetX: coordinate.optional(),
    gridOffsetY: coordinate.optional(),
    gridVisible: z.boolean().optional(),
  })
  .refine(someChange);

/** A new scene, empty or with an uploaded map. It starts unshown and goes last. */
export const SceneCreateIntentSchema = z.strictObject({
  type: z.literal("scene.create"),
  roomId,
  requestId: BoardRequestIdSchema,
  name: sceneName,
  mapAssetId: id.optional(),
  gridSize: size.optional(),
  gridVisible: z.boolean().optional(),
  /** A generated dungeon instead of an image (D-84). */
  dungeon: DungeonSchema.optional(),
  /** The places of a generated kingdom (D-85). */
  places: MapPlacesSchema.optional(),
  /** Makes it hang from another scene of the room, as the map of one of its places. */
  parent: z
    .strictObject({ sceneId, placeId: MapPlaceIdSchema.optional() })
    .optional(),
});

/**
 * A copy of a scene, with its tokens and drawings under new ids. Never shown at first, and
 * placed last. Without `name`, the copy takes the name of the original.
 */
export const SceneDuplicateIntentSchema = z.strictObject({
  type: z.literal("scene.duplicate"),
  ...intentBase,
  name: sceneName.optional(),
});

/** The whole order of the room's scenes. It must name every scene exactly once. */
export const SceneReorderIntentSchema = z
  .strictObject({
    type: z.literal("scene.reorder"),
    roomId,
    requestId: BoardRequestIdSchema,
    sceneIds: z.array(sceneId).min(1).max(BOARD_MAX_SCENES),
  })
  .refine((v) => new Set(v.sceneIds).size === v.sceneIds.length);

/** Deletes a scene with its tokens and drawings. If it was shown, the table goes empty. */
export const SceneRemoveIntentSchema = z.strictObject({
  type: z.literal("scene.remove"),
  ...intentBase,
});

/**
 * Chooses the zone of the map the screen shows, or the whole map with `null`. Only the game
 * master. Without `expectedRevision` it applies to the scene as the server holds it.
 */
export const DisplayViewIntentSchema = z.strictObject({
  type: z.literal("display.view"),
  roomId,
  sceneId,
  requestId: BoardRequestIdSchema,
  expectedRevision: expectedRevision.optional(),
  rect: ViewRectSchema.nullable(),
});

/**
 * Uncovers or covers part of a dungeon. It carries no `expectedRevision`: it says how one
 * thing must be, so it cannot clash with another change.
 */
export const DungeonSetIntentSchema = z.strictObject({
  type: z.literal("dungeon.set"),
  roomId,
  sceneId,
  requestId: BoardRequestIdSchema,
  expectedRevision: expectedRevision.optional(),
  change: DungeonChangeSchema,
});

/**
 * A position while dragging. Relayed to the table at a limited rate, never saved and
 * never numbered: the final position is a `token.move`.
 */
export const TokenDragIntentSchema = z.strictObject({
  type: z.literal("token.drag"),
  roomId,
  sceneId,
  tokenId: id,
  x: coordinate,
  y: coordinate,
});

/** Puts a scene on the table, or nothing with `null`. Players and displays get its snapshot. */
export const SceneShowIntentSchema = z.strictObject({
  type: z.literal("scene.show"),
  roomId,
  sceneId: sceneId.nullable(),
  requestId: BoardRequestIdSchema,
});

/**
 * Asks for the whole scene again: after a gap in `seq` or a rejected change. The game
 * master may name any scene of the room; players and displays always get the one shown.
 */
export const BoardSyncIntentSchema = z.strictObject({
  type: z.literal("board.sync"),
  roomId,
  sceneId: sceneId.optional(),
});

export type TokenAddIntent = z.infer<typeof TokenAddIntentSchema>;
export type TokenMoveIntent = z.infer<typeof TokenMoveIntentSchema>;
export type TokenUpdateIntent = z.infer<typeof TokenUpdateIntentSchema>;
export type TokenRemoveIntent = z.infer<typeof TokenRemoveIntentSchema>;
export type DrawingAddIntent = z.infer<typeof DrawingAddIntentSchema>;
export type DrawingUpdateIntent = z.infer<typeof DrawingUpdateIntentSchema>;
export type DrawingRemoveIntent = z.infer<typeof DrawingRemoveIntentSchema>;
export type SceneUpdateIntent = z.infer<typeof SceneUpdateIntentSchema>;
export type SceneCreateIntent = z.infer<typeof SceneCreateIntentSchema>;
export type SceneDuplicateIntent = z.infer<typeof SceneDuplicateIntentSchema>;
export type SceneReorderIntent = z.infer<typeof SceneReorderIntentSchema>;
export type SceneRemoveIntent = z.infer<typeof SceneRemoveIntentSchema>;
/** Changes to the list of scenes of a room. Only the game master may send them. */
export type SceneListIntent =
  | SceneCreateIntent
  | SceneDuplicateIntent
  | SceneReorderIntent
  | SceneRemoveIntent;
export type DisplayViewIntent = z.infer<typeof DisplayViewIntentSchema>;
export type TokenDragIntent = z.infer<typeof TokenDragIntentSchema>;
export type DungeonSetIntent = z.infer<typeof DungeonSetIntentSchema>;
export type SceneShowIntent = z.infer<typeof SceneShowIntentSchema>;
export type BoardSyncIntent = z.infer<typeof BoardSyncIntentSchema>;
/** A change to a scene that is saved: it carries `requestId` and `expectedRevision`. */
export type BoardChangeIntent =
  | TokenAddIntent
  | TokenMoveIntent
  | TokenUpdateIntent
  | TokenRemoveIntent
  | DrawingAddIntent
  | DrawingUpdateIntent
  | DrawingRemoveIntent
  | SceneUpdateIntent;
/** Something a client asks of the board. The server decides. */
export type BoardIntent =
  | BoardChangeIntent
  | SceneListIntent
  | DisplayViewIntent
  | DungeonSetIntent
  | TokenDragIntent
  | SceneShowIntent
  | BoardSyncIntent;

/**
 * The only board messages a client may send. Everything else on the board is an event,
 * and an event that arrives from a client is ignored.
 */
export const BOARD_INTENT_TYPES = [
  "token.add",
  "token.move",
  "token.update",
  "token.remove",
  "drawing.add",
  "drawing.update",
  "drawing.remove",
  "scene.update",
  "scene.create",
  "scene.duplicate",
  "scene.reorder",
  "scene.remove",
  "display.view",
  "dungeon.set",
  "token.drag",
  "scene.show",
  "board.sync",
] as const satisfies readonly BoardIntent["type"][];

const intentTypes: ReadonlySet<string> = new Set(BOARD_INTENT_TYPES);

export function isBoardIntent(message: {
  type: string;
}): message is BoardIntent {
  return intentTypes.has(message.type);
}

// ---------------------------------------------------------------------------
// Events: server to client, one shape per audience
// ---------------------------------------------------------------------------

const eventBase = { roomId, sceneId, seq };

/** Builds the public and game master versions of an event that carries an element. */
function eventPair<
  T extends string,
  K extends string,
  P extends z.ZodType,
  G extends z.ZodType,
>(type: T, key: K, publicValue: P, gmValue: G) {
  return {
    public: z.strictObject({
      type: z.literal(type),
      ...eventBase,
      ...({ [key]: publicValue } as Record<K, P>),
    }),
    gm: z.strictObject({
      type: z.literal(type),
      ...eventBase,
      ...({ [key]: gmValue } as Record<K, G>),
    }),
  };
}

/** A new scene. Only the game master gets it: a scene starts unshown. */
export const SceneCreatedEventSchema = z.strictObject({
  type: z.literal("scene.created"),
  ...eventBase,
  scene: GmSceneSchema,
});

const snapshot = eventPair(
  "scene.snapshot",
  "scene",
  PublicSceneSchema,
  GmSceneSchema,
);
const sceneUpdated = eventPair(
  "scene.updated",
  "scene",
  PublicSceneFieldsSchema,
  GmSceneFieldsSchema,
);
const tokenCreated = eventPair(
  "token.created",
  "token",
  PublicTokenSchema,
  GmTokenSchema,
);
const tokenUpdated = eventPair(
  "token.updated",
  "token",
  PublicTokenSchema,
  GmTokenSchema,
);
const drawingCreated = eventPair(
  "drawing.created",
  "drawing",
  PublicDrawingSchema,
  GmDrawingSchema,
);
const drawingUpdated = eventPair(
  "drawing.updated",
  "drawing",
  PublicDrawingSchema,
  GmDrawingSchema,
);

/** Whole scene: on connecting and after a gap in `seq`. `seq` is the current number. */
export const PublicSceneSnapshotEventSchema = snapshot.public;
export const GmSceneSnapshotEventSchema = snapshot.gm;
/** Map or grid changed. */
export const PublicSceneUpdatedEventSchema = sceneUpdated.public;
export const GmSceneUpdatedEventSchema = sceneUpdated.gm;
/** A token appeared: new, or shown after being hidden. Always the whole token. */
export const PublicTokenCreatedEventSchema = tokenCreated.public;
export const GmTokenCreatedEventSchema = tokenCreated.gm;
/** A token already known changed. Always the whole token. */
export const PublicTokenUpdatedEventSchema = tokenUpdated.public;
export const GmTokenUpdatedEventSchema = tokenUpdated.gm;
/** A token already known went away: removed, or hidden. Same shape for everyone. */
export const TokenRemovedEventSchema = z.strictObject({
  type: z.literal("token.removed"),
  ...eventBase,
  tokenId: id,
});
export const PublicDrawingCreatedEventSchema = drawingCreated.public;
export const GmDrawingCreatedEventSchema = drawingCreated.gm;
export const PublicDrawingUpdatedEventSchema = drawingUpdated.public;
export const GmDrawingUpdatedEventSchema = drawingUpdated.gm;
export const DrawingRemovedEventSchema = z.strictObject({
  type: z.literal("drawing.removed"),
  ...eventBase,
  drawingId: id,
});

// ---------------------------------------------------------------------------
// Messages outside the numbered stream
// ---------------------------------------------------------------------------

/**
 * A token being dragged. Not numbered and not saved: losing one leaves no gap, and the
 * final position comes as `token.updated`. Players and displays get it only for a token
 * they can see on the scene shown.
 */
export const TokenDraggedEventSchema = z.strictObject({
  type: z.literal("token.dragged"),
  roomId,
  sceneId,
  tokenId: id,
  x: coordinate,
  y: coordinate,
});

/** Players and displays: no scene is on the table. */
export const BoardEmptyEventSchema = z.strictObject({
  type: z.literal("board.empty"),
  roomId,
});

/** Game master only: which scene is on the table, if any. */
export const SceneShownEventSchema = z.strictObject({
  type: z.literal("scene.shown"),
  roomId,
  sceneId: sceneId.nullable(),
});

/**
 * Game master only: the scenes of the room in order, with their names. Sent when joining and
 * on every `board.sync`; after that, `scene.created`, `scene.removed` and `scene.reordered`
 * keep it up to date. Players and displays never get any of these: a scene that is not on
 * the table does not exist for them, not even its name.
 */
export const SceneListEventSchema = z.strictObject({
  type: z.literal("scene.list"),
  roomId,
  scenes: z.array(
    z.strictObject({
      id: sceneId,
      name: sceneName,
      parentId: sceneId.optional(),
      placeId: MapPlaceIdSchema.optional(),
    }),
  ),
});

/** Game master only: a scene was deleted. */
export const SceneRemovedEventSchema = z.strictObject({
  type: z.literal("scene.removed"),
  roomId,
  sceneId,
});

/** Game master only: the new order of the scenes, complete. */
export const SceneReorderedEventSchema = z.strictObject({
  type: z.literal("scene.reordered"),
  roomId,
  sceneIds: z.array(sceneId).max(BOARD_MAX_SCENES),
});

/**
 * Game master only: a change was saved. Every game master socket of the room gets it, so
 * each knows the revision to send next; `requestId` lets the sender match its intent.
 * The events of that change come right before it on the same socket, with nothing in
 * between: after `token.add` or `drawing.add`, the `*.created` just before this message is
 * the new element (its id replaces the one the client drew with). This is the only place
 * the revision comes from: a change that alters nothing visible still moves it.
 */
export const BoardAcceptedEventSchema = z.strictObject({
  type: z.literal("board.accepted"),
  roomId,
  sceneId,
  requestId: BoardRequestIdSchema,
  revision: z.number().int().min(0),
});

/** Why a change was not saved. Same names as the repository's failures. */
export const BOARD_REJECTION_REASONS = [
  "not_found",
  "conflict",
  "limit",
  "invalid_asset",
  "invalid_character",
  "invalid_zone",
] as const;
export type BoardRejectionReason = (typeof BOARD_REJECTION_REASONS)[number];

/**
 * Only to the game master socket that sent the intent: nothing was saved or broadcast,
 * so undo the change drawn in advance (and ask for `board.sync` on a conflict). A scene of
 * another room is `not_found`, like one that does not exist. Players never get one.
 */
export const BoardRejectedEventSchema = z.strictObject({
  type: z.literal("board.rejected"),
  roomId,
  sceneId: sceneId.nullable(),
  requestId: BoardRequestIdSchema,
  reason: z.enum(BOARD_REJECTION_REASONS),
});

export type TokenDraggedEvent = z.infer<typeof TokenDraggedEventSchema>;
export type BoardEmptyEvent = z.infer<typeof BoardEmptyEventSchema>;
export type SceneShownEvent = z.infer<typeof SceneShownEventSchema>;
export type SceneListEvent = z.infer<typeof SceneListEventSchema>;
export type SceneRemovedEvent = z.infer<typeof SceneRemovedEventSchema>;
export type SceneReorderedEvent = z.infer<typeof SceneReorderedEventSchema>;
export type BoardAcceptedEvent = z.infer<typeof BoardAcceptedEventSchema>;
export type BoardRejectedEvent = z.infer<typeof BoardRejectedEventSchema>;
/** What players and displays may get besides numbered events. */
export type PublicBoardSignal = TokenDraggedEvent | BoardEmptyEvent;
/** What the game master may get besides numbered events. */
export type GmBoardSignal =
  | TokenDraggedEvent
  | SceneShownEvent
  | SceneListEvent
  | SceneRemovedEvent
  | SceneReorderedEvent
  | BoardAcceptedEvent
  | BoardRejectedEvent;

/** Every board event a player or display may receive. */
export const PublicBoardEventSchema = z.discriminatedUnion("type", [
  PublicSceneSnapshotEventSchema,
  PublicSceneUpdatedEventSchema,
  PublicTokenCreatedEventSchema,
  PublicTokenUpdatedEventSchema,
  TokenRemovedEventSchema,
  PublicDrawingCreatedEventSchema,
  PublicDrawingUpdatedEventSchema,
  DrawingRemovedEventSchema,
]);

/** Every board event the game master may receive. */
export const GmBoardEventSchema = z.discriminatedUnion("type", [
  SceneCreatedEventSchema,
  GmSceneSnapshotEventSchema,
  GmSceneUpdatedEventSchema,
  GmTokenCreatedEventSchema,
  GmTokenUpdatedEventSchema,
  TokenRemovedEventSchema,
  GmDrawingCreatedEventSchema,
  GmDrawingUpdatedEventSchema,
  DrawingRemovedEventSchema,
]);

export type PublicSceneSnapshotEvent = z.infer<
  typeof PublicSceneSnapshotEventSchema
>;
export type GmSceneSnapshotEvent = z.infer<typeof GmSceneSnapshotEventSchema>;
export type PublicBoardEvent = z.infer<typeof PublicBoardEventSchema>;
export type GmBoardEvent = z.infer<typeof GmBoardEventSchema>;
export type BoardEvent =
  PublicBoardEvent | GmBoardEvent | PublicBoardSignal | GmBoardSignal;

/** Board messages keyed by `type`, for `parseIncomingMessage`. */
export const boardMessageSchemas = {
  "token.add": TokenAddIntentSchema,
  "token.move": TokenMoveIntentSchema,
  "token.update": TokenUpdateIntentSchema,
  "token.remove": TokenRemoveIntentSchema,
  "drawing.add": DrawingAddIntentSchema,
  "drawing.update": DrawingUpdateIntentSchema,
  "drawing.remove": DrawingRemoveIntentSchema,
  "scene.update": SceneUpdateIntentSchema,
  "scene.create": SceneCreateIntentSchema,
  "scene.duplicate": SceneDuplicateIntentSchema,
  "scene.reorder": SceneReorderIntentSchema,
  "scene.remove": SceneRemoveIntentSchema,
  "display.view": DisplayViewIntentSchema,
  "dungeon.set": DungeonSetIntentSchema,
  "token.drag": TokenDragIntentSchema,
  "scene.show": SceneShowIntentSchema,
  "board.sync": BoardSyncIntentSchema,
  "token.dragged": TokenDraggedEventSchema,
  "board.empty": BoardEmptyEventSchema,
  "scene.shown": SceneShownEventSchema,
  "scene.list": SceneListEventSchema,
  "scene.removed": SceneRemovedEventSchema,
  "scene.reordered": SceneReorderedEventSchema,
  "board.accepted": BoardAcceptedEventSchema,
  "board.rejected": BoardRejectedEventSchema,
  "scene.created": SceneCreatedEventSchema,
  "scene.snapshot": z.union([snapshot.public, snapshot.gm]),
  "scene.updated": z.union([sceneUpdated.public, sceneUpdated.gm]),
  "token.created": z.union([tokenCreated.public, tokenCreated.gm]),
  "token.updated": z.union([tokenUpdated.public, tokenUpdated.gm]),
  "token.removed": TokenRemovedEventSchema,
  "drawing.created": z.union([drawingCreated.public, drawingCreated.gm]),
  "drawing.updated": z.union([drawingUpdated.public, drawingUpdated.gm]),
  "drawing.removed": DrawingRemovedEventSchema,
} as const;
