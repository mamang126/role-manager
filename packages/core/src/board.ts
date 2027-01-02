import type {
  DrawingData,
  GmDungeon,
  GmBoardEvent,
  GmDrawing,
  GmScene,
  GmSceneFields,
  GmSceneSnapshotEvent,
  GmToken,
  MapPlace,
  PublicBoardEvent,
  PublicDrawing,
  PublicScene,
  PublicSceneFields,
  PublicSceneSnapshotEvent,
  PublicToken,
  ViewRect,
} from "@role-manager/protocol";
import type { Audience } from "./audience";
import { isLit, litCells, publicDungeon } from "./dungeon";

/*
 * What each audience sees of a board scene (D-64). Pure functions: no I/O, no clock.
 *
 * Every view is built field by field from an allow list, never by copying a record and
 * deleting keys, so a new column cannot reach a player by accident. Events come only from
 * comparing two views of the same audience: something absent from both views cannot
 * appear in an event for that audience, whatever happened to it in between.
 */

/** A token as the server holds it. `TokenRecord` from `db` fits as is. */
export interface BoardToken {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  name: string;
  color: string;
  hidden: boolean;
  characterId: string | null;
  assetId: string | null;
  monsterId?: string | null;
}

/** A drawing as the server holds it. `DrawingRecord` from `db` fits as is. */
export interface BoardDrawing {
  id: string;
  data: DrawingData;
  color: string;
  thickness: number;
  hidden: boolean;
}

/** A whole scene: `SceneRecord` from `db` plus its tokens and drawings, oldest first. */
export interface BoardScene {
  id: string;
  roomId: string;
  name: string;
  mapAssetId: string | null;
  /** The zone of the map the screen shows, or `null` for the whole map. */
  viewRect: ViewRect | null;
  gridSize: number;
  gridOffsetX: number;
  gridOffsetY: number;
  gridVisible: boolean;
  /** A generated dungeon, with what has been revealed of it. */
  dungeon?: GmDungeon | null | undefined;
  /** The places of a kingdom map (D-85). Game master only. */
  places?: readonly MapPlace[] | null | undefined;
  /** The scene this one hangs from, and the place of it. Game master only. */
  parentId?: string | null | undefined;
  placeId?: number | null | undefined;
  revision: number;
  tokens: readonly BoardToken[];
  drawings: readonly BoardDrawing[];
}

/**
 * Change number of a scene for each audience. Each counter goes up by one for every event
 * that audience receives, and only then: a change it does not see leaves no gap.
 */
export type AudienceSeq = Readonly<Record<Audience, number>>;

/** Counters of a scene nobody has received a change of yet. */
export const INITIAL_AUDIENCE_SEQ: AudienceSeq = Object.freeze({
  gm: 0,
  player: 0,
  display: 0,
});

/** Events for each audience, in the order they must be sent. */
export interface BoardMessages {
  gm: GmBoardEvent[];
  player: PublicBoardEvent[];
  display: PublicBoardEvent[];
}

export interface BoardChange {
  messages: BoardMessages;
  /** Counters after these messages. */
  seq: AudienceSeq;
}

export interface DiffSceneOptions {
  /**
   * Whether players and displays are looking at this scene. If not, they get nothing and
   * their counters do not move; they get a snapshot when it is shown.
   */
  shown: boolean;
}

// ---------------------------------------------------------------------------
// Elements, field by field
// ---------------------------------------------------------------------------

type Point = [number, number];
const copyPoint = (p: readonly [number, number]): Point => [p[0], p[1]];

function copyDrawingData(data: DrawingData): DrawingData {
  switch (data.kind) {
    case "stroke":
      return { kind: "stroke", points: data.points.map(copyPoint) };
    case "line":
      return {
        kind: "line",
        from: copyPoint(data.from),
        to: copyPoint(data.to),
      };
    case "arrow":
      return {
        kind: "arrow",
        from: copyPoint(data.from),
        to: copyPoint(data.to),
      };
    case "rectangle":
      return {
        kind: "rectangle",
        x: data.x,
        y: data.y,
        width: data.width,
        height: data.height,
      };
    case "circle":
      return { kind: "circle", x: data.x, y: data.y, radius: data.radius };
    case "gif":
      return {
        kind: "gif",
        gifId: data.gifId,
        x: data.x,
        y: data.y,
        width: data.width,
        height: data.height,
      };
  }
}

function copyViewRect(rect: ViewRect | null): ViewRect | null {
  if (rect === null) return null;
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}

/** The letter that tells the creatures without a number apart, for the game master only. */
const GM_LETTER = /\s\([A-Z]\)$/;

function publicToken(t: BoardToken): PublicToken {
  return {
    id: t.id,
    x: t.x,
    y: t.y,
    width: t.width,
    height: t.height,
    name: t.monsterId ? t.name.replace(GM_LETTER, "") : t.name,
    color: t.color,
    assetId: t.assetId,
  };
}

function gmToken(t: BoardToken): GmToken {
  return {
    ...publicToken(t),
    name: t.name,
    hidden: t.hidden,
    characterId: t.characterId,
    ...(t.monsterId ? { monsterId: t.monsterId } : {}),
  };
}

function publicDrawing(d: BoardDrawing): PublicDrawing {
  return {
    id: d.id,
    data: copyDrawingData(d.data),
    color: d.color,
    thickness: d.thickness,
  };
}

function gmDrawing(d: BoardDrawing): GmDrawing {
  return { ...publicDrawing(d), hidden: d.hidden };
}

function copyPlace(p: MapPlace): MapPlace {
  return {
    id: p.id,
    kind: p.kind,
    name: p.name,
    x: p.x,
    y: p.y,
    seed: p.seed,
    coast: p.coast,
    river: p.river,
  };
}

function publicFields(s: BoardScene): PublicSceneFields {
  return {
    mapAssetId: s.mapAssetId,
    viewRect: copyViewRect(s.viewRect),
    gridSize: s.gridSize,
    gridOffsetX: s.gridOffsetX,
    gridOffsetY: s.gridOffsetY,
    gridVisible: s.gridVisible,
  };
}

function gmFields(s: BoardScene): GmSceneFields {
  // The game master gets the whole dungeon, not what the table sees of it.
  const { dungeon: _public, ...fields } = publicFields(s);
  return {
    ...fields,
    ...(s.dungeon ? { dungeon: s.dungeon } : {}),
    name: s.name,
    ...(s.places?.length ? { places: s.places.map(copyPlace) } : {}),
    ...(s.parentId ? { parentId: s.parentId } : {}),
    ...(s.parentId && s.placeId != null ? { placeId: s.placeId } : {}),
  };
}

/**
 * Whether the table may see a token: not hidden, and, in a dungeon, standing with its
 * centre on a revealed cell.
 */
export function tokenInSight(
  dungeon: GmDungeon | null | undefined,
  token: Pick<BoardToken, "x" | "y" | "width" | "height" | "hidden">,
): boolean {
  if (token.hidden) return false;
  if (!dungeon) return true;
  return isLit(
    litCells(dungeon),
    dungeon.data.width,
    token.x + token.width / 2,
    token.y + token.height / 2,
  );
}

/** The points that say where a drawing is. */
function drawingPoints(data: DrawingData): (readonly [number, number])[] {
  switch (data.kind) {
    case "stroke":
      return data.points;
    case "line":
    case "arrow":
      return [
        data.from,
        data.to,
        [(data.from[0] + data.to[0]) / 2, (data.from[1] + data.to[1]) / 2],
      ];
    case "circle":
      return [[data.x, data.y]];
    case "rectangle":
    case "gif": {
      const { x, y, width, height } = data;
      return [
        [x, y],
        [x + width, y],
        [x, y + height],
        [x + width, y + height],
        [x + width / 2, y + height / 2],
      ];
    }
  }
}

/**
 * Public lists go in id order, not creation order. Ids are random, so the order says
 * nothing about when an element was created: a token shown after being hidden sits where
 * it would if it had just been created.
 */
const byId = (a: { id: string }, b: { id: string }) =>
  a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

/** The scene as the game master sees it: everything, in creation order. */
export function gmScene(scene: BoardScene): GmScene {
  return {
    ...gmFields(scene),
    revision: scene.revision,
    tokens: scene.tokens.map(gmToken),
    drawings: scene.drawings.map(gmDrawing),
  };
}

/**
 * The scene as players and displays see it: map, grid and visible elements only. No
 * name, revision, hidden flag, character link, dates or totals.
 */
export function publicScene(scene: BoardScene): PublicScene {
  const { dungeon } = scene;
  // In a dungeon, what stays in the dark is as hidden as what the game master hid.
  const lit = dungeon ? litCells(dungeon) : null;
  const inSight = (points: (readonly [number, number])[]) =>
    !lit || points.some(([x, y]) => isLit(lit, dungeon!.data.width, x, y));
  return {
    ...publicFields(scene),
    ...(dungeon ? { dungeon: publicDungeon(dungeon) } : {}),
    tokens: scene.tokens
      .filter(
        (t) => !t.hidden && inSight([[t.x + t.width / 2, t.y + t.height / 2]]),
      )
      .map(publicToken)
      .sort(byId),
    drawings: scene.drawings
      .filter((d) => !d.hidden && inSight(drawingPoints(d.data)))
      .map(publicDrawing)
      .sort(byId),
  };
}

export function projectScene(scene: BoardScene, audience: "gm"): GmScene;
export function projectScene(
  scene: BoardScene,
  audience: "player" | "display",
): PublicScene;
export function projectScene(
  scene: BoardScene,
  audience: Audience,
): GmScene | PublicScene;
export function projectScene(scene: BoardScene, audience: Audience) {
  return audience === "gm" ? gmScene(scene) : publicScene(scene);
}

/** The whole scene for one audience. `seq` is its current counter; it does not move. */
export function sceneSnapshot(
  scene: BoardScene,
  audience: "gm",
  seq: number,
): GmSceneSnapshotEvent;
export function sceneSnapshot(
  scene: BoardScene,
  audience: "player" | "display",
  seq: number,
): PublicSceneSnapshotEvent;
export function sceneSnapshot(
  scene: BoardScene,
  audience: Audience,
  seq: number,
): GmSceneSnapshotEvent | PublicSceneSnapshotEvent;
export function sceneSnapshot(
  scene: BoardScene,
  audience: Audience,
  seq: number,
): GmSceneSnapshotEvent | PublicSceneSnapshotEvent {
  const base = { roomId: scene.roomId, sceneId: scene.id, seq };
  return audience === "gm"
    ? { type: "scene.snapshot", ...base, scene: gmScene(scene) }
    : { type: "scene.snapshot", ...base, scene: publicScene(scene) };
}

/**
 * A new scene. Only the game master hears of it: a new scene is not shown, and players
 * get its snapshot when it is. The counters start at zero.
 */
export function sceneCreated(scene: BoardScene): BoardChange {
  return {
    messages: {
      gm: [
        {
          type: "scene.created",
          roomId: scene.roomId,
          sceneId: scene.id,
          seq: INITIAL_AUDIENCE_SEQ.gm,
          scene: gmScene(scene),
        },
      ],
      player: [],
      display: [],
    },
    seq: INITIAL_AUDIENCE_SEQ,
  };
}

// ---------------------------------------------------------------------------
// Changes
// ---------------------------------------------------------------------------

interface View<F, T extends { id: string }, D extends { id: string }> {
  fields: F;
  tokens: readonly T[];
  drawings: readonly D[];
}

/** An event before it gets its place: no room, scene or number yet. */
type Draft = { type: string } & Record<string, unknown>;

/** Builds and numbers events, so a counter can only move with an event. */
class Outbox<E> {
  readonly events: E[] = [];
  constructor(
    private readonly roomId: string,
    private readonly sceneId: string,
    private seq: number,
  ) {}

  get current() {
    return this.seq;
  }

  push(draft: Draft) {
    this.seq += 1;
    const { roomId, sceneId, seq } = this;
    // Shapes come from the views; tests check every event against the protocol schemas.
    this.events.push({ ...draft, roomId, sceneId, seq } as E);
  }
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Compares two views of the same audience. Per element:
 * - absent before and after (or hidden in both): nothing;
 * - absent before, present after (new, or shown): `created` with the whole element;
 * - present before, absent after (removed, or hidden): `removed` with its id;
 * - present in both: `updated` with the whole element, only if this view changed.
 */
function diffView<F, T extends { id: string }, D extends { id: string }>(
  before: View<F, T, D>,
  after: View<F, T, D>,
  out: Outbox<unknown>,
) {
  const push = (draft: Draft) => out.push(draft);

  if (!same(before.fields, after.fields)) {
    push({ type: "scene.updated", scene: after.fields });
  }
  diffElements(before.tokens, after.tokens, push, {
    created: (token) => ({ type: "token.created", token }),
    updated: (token) => ({ type: "token.updated", token }),
    removed: (tokenId) => ({ type: "token.removed", tokenId }),
  });
  diffElements(before.drawings, after.drawings, push, {
    created: (drawing) => ({ type: "drawing.created", drawing }),
    updated: (drawing) => ({ type: "drawing.updated", drawing }),
    removed: (drawingId) => ({ type: "drawing.removed", drawingId }),
  });
}

function diffElements<T extends { id: string }>(
  before: readonly T[],
  after: readonly T[],
  push: (draft: Draft) => void,
  make: {
    created: (element: T) => Draft;
    updated: (element: T) => Draft;
    removed: (id: string) => Draft;
  },
) {
  const old = new Map(before.map((e) => [e.id, e]));
  const now = new Set(after.map((e) => e.id));
  for (const element of before) {
    if (!now.has(element.id)) push(make.removed(element.id));
  }
  for (const element of after) {
    const previous = old.get(element.id);
    if (previous === undefined) push(make.created(element));
    else if (!same(previous, element)) push(make.updated(element));
  }
}

const gmView = (s: BoardScene) => {
  const { tokens, drawings, ...fields } = gmScene(s);
  const { revision: _revision, ...rest } = fields;
  return { fields: rest, tokens, drawings };
};

const publicView = (s: BoardScene) => {
  const { tokens, drawings, ...fields } = publicScene(s);
  return { fields, tokens, drawings };
};

/**
 * What each audience receives when a scene goes from `before` to `after`, and the
 * counters afterwards. `before` and `after` are the whole scene, hidden elements
 * included; `seq` are the counters as they stand.
 *
 * A change nobody in an audience can see produces no event for it and leaves its counter
 * alone. A scene that is not shown sends nothing to players or displays.
 */
export function diffScene(
  before: BoardScene,
  after: BoardScene,
  seq: AudienceSeq,
  options: DiffSceneOptions,
): BoardChange {
  if (before.id !== after.id || before.roomId !== after.roomId) {
    throw new Error("diffScene compares two states of the same scene");
  }
  const { roomId, id: sceneId } = after;

  const gm = new Outbox<GmBoardEvent>(roomId, sceneId, seq.gm);
  diffView(gmView(before), gmView(after), gm);

  const player = new Outbox<PublicBoardEvent>(roomId, sceneId, seq.player);
  const display = new Outbox<PublicBoardEvent>(roomId, sceneId, seq.display);
  if (options.shown) {
    const from = publicView(before);
    const to = publicView(after);
    diffView(from, to, player);
    diffView(from, to, display);
  }

  return {
    messages: {
      gm: gm.events,
      player: player.events,
      display: display.events,
    },
    seq: { gm: gm.current, player: player.current, display: display.current },
  };
}
