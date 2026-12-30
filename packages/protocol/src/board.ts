import { z } from "zod";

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
/** Largest coordinate or size, in map units, that the board accepts. */
export const BOARD_MAX_COORDINATE = 1_000_000;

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

/** What a drawing holds, by kind. Everything is in map units. */
export const DrawingDataSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("stroke"),
    points: z.array(point).min(2).max(BOARD_MAX_STROKE_POINTS),
  }),
  z.strictObject({ kind: z.literal("line"), from: point, to: point }),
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

const publicSceneFieldsShape = {
  mapAssetId: id.nullable(),
  gridSize: size,
  gridOffsetX: coordinate,
  gridOffsetY: coordinate,
};

/** Scene settings players and displays see: map and grid, no name, order or revision. */
export const PublicSceneFieldsSchema = z.strictObject(publicSceneFieldsShape);
export const GmSceneFieldsSchema = z.strictObject({
  ...publicSceneFieldsShape,
  name: sceneName,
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
  name: sceneName,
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

const intentBase = { roomId, sceneId };

/** At least one change; an empty update is not an intent. */
const someChange = (value: object) =>
  Object.entries(value).some(
    ([key, v]) =>
      !["type", "roomId", "sceneId", "tokenId", "drawingId"].includes(key) &&
      v !== undefined,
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
  })
  .refine(someChange);

export type TokenAddIntent = z.infer<typeof TokenAddIntentSchema>;
export type TokenMoveIntent = z.infer<typeof TokenMoveIntentSchema>;
export type TokenUpdateIntent = z.infer<typeof TokenUpdateIntentSchema>;
export type TokenRemoveIntent = z.infer<typeof TokenRemoveIntentSchema>;
export type DrawingAddIntent = z.infer<typeof DrawingAddIntentSchema>;
export type DrawingUpdateIntent = z.infer<typeof DrawingUpdateIntentSchema>;
export type DrawingRemoveIntent = z.infer<typeof DrawingRemoveIntentSchema>;
export type SceneUpdateIntent = z.infer<typeof SceneUpdateIntentSchema>;
/** Something a client asks to change on the board. The server decides. */
export type BoardIntent =
  | TokenAddIntent
  | TokenMoveIntent
  | TokenUpdateIntent
  | TokenRemoveIntent
  | DrawingAddIntent
  | DrawingUpdateIntent
  | DrawingRemoveIntent
  | SceneUpdateIntent;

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
export type BoardEvent = PublicBoardEvent | GmBoardEvent;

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
