/*
 * Leak battery for the board views. Test support only: not exported from the package.
 *
 * It plays random game master sequences against a board implementation and checks, for
 * every message a player or display gets, the serialized JSON as a whole. The oracle here
 * is written apart from `board.ts` on purpose: it does not reuse the views it checks.
 *
 * Besides the per-message checks there are two metamorphic ones, which catch counts,
 * numbering gaps, ordering and dates without a rule per field:
 * - non-interference: the public output of a step does not change if every hidden
 *   element and every game master only field is stripped from both scenes;
 * - same story: a sequence and a copy with extra hidden-only actions (and with some
 *   visible tokens created hidden earlier and shown later) give byte-identical public
 *   streams and snapshots.
 */
import {
  GmBoardEventSchema,
  PublicBoardEventSchema,
  type GmBoardEvent,
  type PublicBoardEvent,
  type PublicSceneSnapshotEvent,
} from "@role-manager/protocol";
import {
  INITIAL_AUDIENCE_SEQ,
  diffScene,
  sceneSnapshot,
  type AudienceSeq,
  type BoardChange,
  type BoardDrawing,
  type BoardScene,
  type BoardToken,
  type DiffSceneOptions,
} from "../board";

// ---------------------------------------------------------------------------
// Implementation under test
// ---------------------------------------------------------------------------

export interface BoardImpl {
  diff(
    before: BoardScene,
    after: BoardScene,
    seq: AudienceSeq,
    options: DiffSceneOptions,
  ): BoardChange;
  snapshot(
    scene: BoardScene,
    audience: "player" | "display",
    seq: number,
  ): PublicSceneSnapshotEvent;
}

export const realBoard: BoardImpl = {
  diff: diffScene,
  snapshot: (scene, audience, seq) => sceneSnapshot(scene, audience, seq),
};

// ---------------------------------------------------------------------------
// Deterministic randomness and sentinels
// ---------------------------------------------------------------------------

/** Small seeded generator (mulberry32). Same seed, same sequence. */
export function seededRandom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Rng = ReturnType<typeof seededRandom>;

const pick = <T>(rng: Rng, items: readonly T[]): T =>
  items[Math.floor(rng() * items.length)] as T;

/**
 * Every id, name, color, character and asset the battery invents is unique and fixed
 * width, and is searched for with its JSON quotes, so a match is never by chance.
 */
class Sentinels {
  readonly all = new Set<string>();
  private n = 0;
  next(prefix: string) {
    this.n += 1;
    const value = `${prefix}-${String(this.n).padStart(6, "0")}`;
    this.all.add(value);
    return value;
  }
}

/** Revisions and dates live in ranges no coordinate, size or `seq` can reach. */
const REVISION_BASE = 900_000;
const CLOCK_BASE = 7_000_000;
const FORBIDDEN_NUMBER = /(?<![\d.])(9\d{5}|7\d{6})(?![\d.])/;
const FORBIDDEN_KEYS = new Set([
  "hidden",
  "characterId",
  "revision",
  "createdAt",
  "updatedAt",
  "position",
  "count",
  "total",
]);

// ---------------------------------------------------------------------------
// Scene model: what the server would hold, with extra columns that must not leak
// ---------------------------------------------------------------------------

interface ModelToken extends BoardToken {
  createdAt: number;
  updatedAt: number;
}
interface ModelDrawing extends BoardDrawing {
  createdAt: number;
}
interface ModelScene extends BoardScene {
  tokens: ModelToken[];
  drawings: ModelDrawing[];
  position: number;
  createdAt: number;
  updatedAt: number;
}

type TokenFields = Omit<BoardToken, "id">;
type DrawingFields = Pick<BoardDrawing, "color" | "thickness" | "hidden">;
type SceneFields = Pick<
  BoardScene,
  | "name"
  | "mapAssetId"
  | "gridSize"
  | "gridOffsetX"
  | "gridOffsetY"
  | "gridVisible"
>;

/** What the game master does. Mirrors the board intents of `protocol`. */
export type Action =
  | { kind: "token.add"; token: BoardToken }
  | { kind: "token.update"; id: string; changes: Partial<TokenFields> }
  | { kind: "token.remove"; id: string }
  | { kind: "drawing.add"; drawing: BoardDrawing }
  | { kind: "drawing.update"; id: string; changes: Partial<DrawingFields> }
  | { kind: "drawing.remove"; id: string }
  | { kind: "scene.update"; changes: Partial<SceneFields> };

function apply(scene: ModelScene, action: Action, clock: number): ModelScene {
  const next: ModelScene = {
    ...scene,
    revision: scene.revision + 1,
    updatedAt: clock,
  };
  switch (action.kind) {
    case "token.add":
      next.tokens = [
        ...scene.tokens,
        { ...action.token, createdAt: clock, updatedAt: clock },
      ];
      break;
    case "token.update":
      next.tokens = scene.tokens.map((t) =>
        t.id === action.id ? { ...t, ...action.changes, updatedAt: clock } : t,
      );
      break;
    case "token.remove":
      next.tokens = scene.tokens.filter((t) => t.id !== action.id);
      break;
    case "drawing.add":
      next.drawings = [
        ...scene.drawings,
        { ...action.drawing, createdAt: clock },
      ];
      break;
    case "drawing.update":
      next.drawings = scene.drawings.map((d) =>
        d.id === action.id ? { ...d, ...action.changes } : d,
      );
      break;
    case "drawing.remove":
      next.drawings = scene.drawings.filter((d) => d.id !== action.id);
      break;
    case "scene.update":
      Object.assign(next, action.changes);
      break;
  }
  return next;
}

function initialScene(names: Sentinels): ModelScene {
  return {
    id: "scene-000000",
    roomId: "room-000000",
    name: names.next("scene-name"),
    mapAssetId: null,
    viewRect: null,
    gridSize: 5,
    gridOffsetX: 0,
    gridOffsetY: 0,
    gridVisible: true,
    revision: REVISION_BASE,
    tokens: [],
    drawings: [],
    position: 3,
    createdAt: CLOCK_BASE,
    updatedAt: CLOCK_BASE,
  };
}

// ---------------------------------------------------------------------------
// Sequence generation
// ---------------------------------------------------------------------------

const coord = (rng: Rng) => Math.round(rng() * 2000) / 4;
const dimension = (rng: Rng) => 1 + Math.floor(rng() * 3);

function newToken(rng: Rng, names: Sentinels, hidden: boolean): BoardToken {
  return {
    id: names.next("tok"),
    x: coord(rng),
    y: coord(rng),
    width: dimension(rng),
    height: dimension(rng),
    name: names.next("tname"),
    color: names.next("tcolor"),
    hidden,
    characterId: rng() < 0.4 ? names.next("chr") : null,
    assetId: rng() < 0.3 ? names.next("asset") : null,
  };
}

function newDrawing(rng: Rng, names: Sentinels, hidden: boolean): BoardDrawing {
  const kind = pick(rng, [
    "stroke",
    "line",
    "arrow",
    "rectangle",
    "circle",
  ] as const);
  const data: BoardDrawing["data"] =
    kind === "stroke"
      ? {
          kind,
          points: Array.from({ length: 2 + Math.floor(rng() * 4) }, () => [
            coord(rng),
            coord(rng),
          ]),
        }
      : kind === "line" || kind === "arrow"
        ? { kind, from: [coord(rng), coord(rng)], to: [coord(rng), coord(rng)] }
        : kind === "rectangle"
          ? { kind, x: coord(rng), y: coord(rng), width: 2, height: 3 }
          : { kind, x: coord(rng), y: coord(rng), radius: 2 };
  return {
    id: names.next("drw"),
    data,
    color: names.next("dcolor"),
    thickness: dimension(rng),
    hidden,
  };
}

/** Changes to a token that leave its visibility alone. */
function tokenChanges(
  rng: Rng,
  names: Sentinels,
  only?: "private",
): Partial<TokenFields> {
  if (only === "private") {
    return rng() < 0.5
      ? { characterId: names.next("chr") }
      : { characterId: null };
  }
  const changes: Partial<TokenFields> = {};
  if (rng() < 0.5) changes.name = names.next("tname");
  if (rng() < 0.4) changes.color = names.next("tcolor");
  if (rng() < 0.3) changes.width = dimension(rng);
  if (rng() < 0.3) changes.characterId = names.next("chr");
  if (rng() < 0.2) changes.assetId = names.next("asset");
  if (Object.keys(changes).length === 0) changes.name = names.next("tname");
  return changes;
}

/** One random game master action on the scene as it stands. */
function randomAction(rng: Rng, names: Sentinels, scene: ModelScene): Action {
  const tokens = scene.tokens;
  const drawings = scene.drawings;
  const r = rng();
  if (tokens.length > 0 && r < 0.62) {
    const target = pick(rng, tokens);
    const s = rng();
    if (s < 0.25)
      return {
        kind: "token.update",
        id: target.id,
        changes: { x: coord(rng), y: coord(rng) },
      };
    if (s < 0.45)
      return {
        kind: "token.update",
        id: target.id,
        changes: { hidden: !target.hidden },
      };
    if (s < 0.53)
      return {
        kind: "token.update",
        id: target.id,
        changes: { hidden: true, name: names.next("tname") },
      };
    if (s < 0.63)
      return {
        kind: "token.update",
        id: target.id,
        changes: tokenChanges(rng, names, "private"),
      };
    if (s < 0.83)
      return {
        kind: "token.update",
        id: target.id,
        changes: tokenChanges(rng, names),
      };
    return { kind: "token.remove", id: target.id };
  }
  if (drawings.length > 0 && r < 0.75) {
    const target = pick(rng, drawings);
    const s = rng();
    if (s < 0.4)
      return {
        kind: "drawing.update",
        id: target.id,
        changes: { hidden: !target.hidden },
      };
    if (s < 0.7)
      return {
        kind: "drawing.update",
        id: target.id,
        changes:
          rng() < 0.5
            ? { color: names.next("dcolor") }
            : { thickness: dimension(rng) },
      };
    return { kind: "drawing.remove", id: target.id };
  }
  if (r < 0.79) {
    return rng() < 0.5
      ? { kind: "scene.update", changes: { name: names.next("scene-name") } }
      : {
          kind: "scene.update",
          changes:
            rng() < 0.5
              ? { gridSize: dimension(rng) * 5 }
              : { mapAssetId: names.next("map") },
        };
  }
  if (r < 0.88) {
    return {
      kind: "drawing.add",
      drawing: newDrawing(rng, names, rng() < 0.4),
    };
  }
  return { kind: "token.add", token: newToken(rng, names, rng() < 0.4) };
}

/** An action the table cannot see: hidden elements, character links, scene name. */
function hiddenOnlyAction(
  rng: Rng,
  names: Sentinels,
  scene: ModelScene,
  injected: Set<string>,
): Action {
  const ours = scene.tokens.filter((t) => injected.has(t.id));
  const ourDrawings = scene.drawings.filter((d) => injected.has(d.id));
  const r = rng();
  if (ours.length > 0 && r < 0.35) {
    const target = pick(rng, ours);
    const s = rng();
    if (s < 0.3) return { kind: "token.remove", id: target.id };
    return {
      kind: "token.update",
      id: target.id,
      changes:
        s < 0.6 ? { x: coord(rng), y: coord(rng) } : tokenChanges(rng, names),
    };
  }
  if (ourDrawings.length > 0 && r < 0.45) {
    const target = pick(rng, ourDrawings);
    return rng() < 0.5
      ? { kind: "drawing.remove", id: target.id }
      : {
          kind: "drawing.update",
          id: target.id,
          changes: { color: names.next("dcolor") },
        };
  }
  if (scene.tokens.length > 0 && r < 0.6) {
    return {
      kind: "token.update",
      id: pick(rng, scene.tokens).id,
      changes: tokenChanges(rng, names, "private"),
    };
  }
  if (r < 0.67) {
    return {
      kind: "scene.update",
      changes: { name: names.next("scene-name") },
    };
  }
  if (r < 0.8) {
    const drawing = newDrawing(rng, names, true);
    injected.add(drawing.id);
    return { kind: "drawing.add", drawing };
  }
  const token = newToken(rng, names, true);
  injected.add(token.id);
  return { kind: "token.add", token };
}

/** A step of a sequence; `base` is its index in the base sequence, if it has one. */
interface Step {
  action: Action;
  base: number | null;
}

function baseSequence(
  rng: Rng,
  names: Sentinels,
  length: number,
): { steps: Step[]; start: ModelScene } {
  const start = initialScene(names);
  let scene = start;
  const steps: Step[] = [];
  for (let i = 0; i < length; i++) {
    const action = randomAction(rng, names, scene);
    scene = apply(scene, action, 0);
    steps.push({ action, base: i });
  }
  return { steps, start };
}

/**
 * The same story told with more secrets: hidden-only actions between steps, and some
 * visible additions turned into a hidden addition earlier plus a reveal in their place.
 */
function variantSequence(
  rng: Rng,
  names: Sentinels,
  base: Step[],
  start: ModelScene,
): Step[] {
  const early = new Map<number, Action[]>();
  const replaced = new Map<number, Action>();
  base.forEach(({ action }, i) => {
    if (rng() >= 0.5) return;
    let hiddenAdd: Action | undefined;
    if (action.kind === "token.add" && !action.token.hidden) {
      hiddenAdd = {
        kind: "token.add",
        token: { ...action.token, hidden: true },
      };
      replaced.set(i, {
        kind: "token.update",
        id: action.token.id,
        changes: { hidden: false },
      });
    } else if (action.kind === "drawing.add" && !action.drawing.hidden) {
      hiddenAdd = {
        kind: "drawing.add",
        drawing: { ...action.drawing, hidden: true },
      };
      replaced.set(i, {
        kind: "drawing.update",
        id: action.drawing.id,
        changes: { hidden: false },
      });
    }
    if (!hiddenAdd) return;
    const at = Math.floor(rng() * (i + 1));
    early.set(at, [...(early.get(at) ?? []), hiddenAdd]);
  });

  const injected = new Set<string>();
  let scene = start;
  const steps: Step[] = [];
  const push = (step: Step) => {
    scene = apply(scene, step.action, 0);
    steps.push(step);
  };
  base.forEach(({ action }, i) => {
    const extra = Math.floor(rng() * 3);
    for (let k = 0; k < extra; k++) {
      push({
        action: hiddenOnlyAction(rng, names, scene, injected),
        base: null,
      });
    }
    for (const hiddenAdd of early.get(i) ?? []) {
      push({ action: hiddenAdd, base: null });
    }
    push({ action: replaced.get(i) ?? action, base: i });
  });
  return steps;
}

// ---------------------------------------------------------------------------
// Oracle, written without the code under test
// ---------------------------------------------------------------------------

/** JSON with sorted keys, so two objects compare by content only. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        )
      : v,
  );
}

interface PublicState {
  fields: Record<string, unknown>;
  tokens: Map<string, Record<string, unknown>>;
  drawings: Map<string, Record<string, unknown>>;
}

/** What a player should hold: visible elements, public fields only. */
function expectedPublic(scene: BoardScene): PublicState {
  return {
    fields: {
      mapAssetId: scene.mapAssetId,
      viewRect: scene.viewRect,
      gridSize: scene.gridSize,
      gridOffsetX: scene.gridOffsetX,
      gridOffsetY: scene.gridOffsetY,
      gridVisible: scene.gridVisible,
    },
    tokens: new Map(
      scene.tokens
        .filter((t) => !t.hidden)
        .map((t) => [
          t.id,
          {
            id: t.id,
            x: t.x,
            y: t.y,
            width: t.width,
            height: t.height,
            name: t.name,
            color: t.color,
            assetId: t.assetId,
          },
        ]),
    ),
    drawings: new Map(
      scene.drawings
        .filter((d) => !d.hidden)
        .map((d) => [
          d.id,
          { id: d.id, data: d.data, color: d.color, thickness: d.thickness },
        ]),
    ),
  };
}

const stateKey = (s: PublicState) =>
  canonical({
    fields: s.fields,
    tokens: [...s.tokens.values()].sort((a, b) =>
      String(a.id) < String(b.id) ? -1 : 1,
    ),
    drawings: [...s.drawings.values()].sort((a, b) =>
      String(a.id) < String(b.id) ? -1 : 1,
    ),
  });

/** Strings a player may legitimately read after this scene state. */
function publicStrings(scene: BoardScene): Set<string> {
  const out = new Set<string>();
  if (scene.mapAssetId) out.add(scene.mapAssetId);
  for (const t of scene.tokens) {
    if (t.hidden) continue;
    out.add(t.id);
    out.add(t.name);
    out.add(t.color);
    if (t.assetId) out.add(t.assetId);
  }
  for (const d of scene.drawings) {
    if (d.hidden) continue;
    out.add(d.id);
    out.add(d.color);
  }
  return out;
}

/** Same scene without anything a player cannot see, and with game master fields changed. */
function strip(scene: BoardScene): BoardScene {
  return {
    id: scene.id,
    roomId: scene.roomId,
    name: "stripped",
    mapAssetId: scene.mapAssetId,
    viewRect: scene.viewRect,
    gridSize: scene.gridSize,
    gridOffsetX: scene.gridOffsetX,
    gridOffsetY: scene.gridOffsetY,
    gridVisible: scene.gridVisible,
    revision: 1,
    // Rebuilt field by field: dates and any other extra column are left out too.
    tokens: scene.tokens
      .filter((t) => !t.hidden)
      .map((t) => ({
        id: t.id,
        x: t.x,
        y: t.y,
        width: t.width,
        height: t.height,
        name: t.name,
        color: t.color,
        hidden: false,
        characterId: null,
        assetId: t.assetId,
      })),
    drawings: scene.drawings
      .filter((d) => !d.hidden)
      .map((d) => ({
        id: d.id,
        data: d.data,
        color: d.color,
        thickness: d.thickness,
        hidden: false,
      })),
  };
}

// ---------------------------------------------------------------------------
// Clients: apply the stream as a real client would, and complain on anything odd
// ---------------------------------------------------------------------------

export type ViolationKind =
  | "schema"
  | "wrong-scene"
  | "forbidden-key"
  | "forbidden-number"
  | "secret"
  | "gap"
  | "duplicate-id"
  | "unknown-id"
  | "replay"
  | "seq-mismatch"
  | "snapshot-content"
  | "interference"
  | "same-story";

class Report {
  readonly counts = new Map<ViolationKind, number>();
  readonly examples: string[] = [];
  add(kind: ViolationKind, detail: string) {
    this.counts.set(kind, (this.counts.get(kind) ?? 0) + 1);
    if (this.examples.length < 10) this.examples.push(`${kind}: ${detail}`);
  }
  get total() {
    let n = 0;
    for (const v of this.counts.values()) n += v;
    return n;
  }
}

class PublicClient {
  seq: number;
  state: PublicState;
  readonly everSeen = new Set<string>();

  constructor(snapshot: PublicSceneSnapshotEvent) {
    this.seq = snapshot.seq;
    this.state = {
      fields: {
        mapAssetId: snapshot.scene.mapAssetId,
        viewRect: snapshot.scene.viewRect,
        gridSize: snapshot.scene.gridSize,
        gridOffsetX: snapshot.scene.gridOffsetX,
        gridOffsetY: snapshot.scene.gridOffsetY,
        gridVisible: snapshot.scene.gridVisible,
      },
      tokens: new Map(snapshot.scene.tokens.map((t) => [t.id, { ...t }])),
      drawings: new Map(snapshot.scene.drawings.map((d) => [d.id, { ...d }])),
    };
    for (const id of this.state.tokens.keys()) this.everSeen.add(id);
    for (const id of this.state.drawings.keys()) this.everSeen.add(id);
  }

  apply(event: PublicBoardEvent, report: Report) {
    if (event.seq !== this.seq + 1) {
      report.add("gap", `expected ${this.seq + 1}, got ${event.seq}`);
    }
    this.seq = event.seq;
    const { tokens, drawings } = this.state;
    const created = (map: Map<string, unknown>, id: string, value: object) => {
      if (map.has(id)) report.add("duplicate-id", `${event.type} ${id}`);
      map.set(id, { ...value });
      this.everSeen.add(id);
    };
    const known = (map: Map<string, unknown>, id: string) => {
      if (!map.has(id)) report.add("unknown-id", `${event.type} ${id}`);
    };
    switch (event.type) {
      case "scene.snapshot":
        report.add("schema", "unexpected snapshot inside a change");
        break;
      case "scene.updated":
        this.state.fields = { ...event.scene };
        break;
      case "token.created":
        created(tokens, event.token.id, event.token);
        break;
      case "token.updated":
        known(tokens, event.token.id);
        tokens.set(event.token.id, { ...event.token });
        break;
      case "token.removed":
        known(tokens, event.tokenId);
        tokens.delete(event.tokenId);
        break;
      case "drawing.created":
        created(drawings, event.drawing.id, event.drawing);
        break;
      case "drawing.updated":
        known(drawings, event.drawing.id);
        drawings.set(event.drawing.id, { ...event.drawing });
        break;
      case "drawing.removed":
        known(drawings, event.drawingId);
        drawings.delete(event.drawingId);
        break;
    }
  }
}

function findForbiddenKey(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    for (const v of value) {
      const found = findForbiddenKey(v);
      if (found) return found;
    }
  } else if (value && typeof value === "object") {
    for (const [key, v] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(key)) return key;
      const found = findForbiddenKey(v);
      if (found) return found;
    }
  }
  return undefined;
}

/**
 * Checks one public message, as serialized JSON, against what the audience may know.
 * `visibleBefore` are the ids it held before this change: only those may appear in a
 * removal once they are no longer visible.
 */
export function checkPublicMessage(
  message: unknown,
  ctx: {
    roomId: string;
    sceneId: string;
    secrets: Iterable<string>;
    allowed: Set<string>;
    visibleBefore: Set<string>;
  },
  report: Report,
) {
  const json = JSON.stringify(message);
  const parsed = PublicBoardEventSchema.safeParse(message);
  if (!parsed.success) report.add("schema", json.slice(0, 200));
  const m = message as { roomId?: unknown; sceneId?: unknown; type?: unknown };
  if (m.roomId !== ctx.roomId || m.sceneId !== ctx.sceneId) {
    report.add("wrong-scene", json.slice(0, 200));
  }
  const key = findForbiddenKey(message);
  if (key) report.add("forbidden-key", `${key} in ${json.slice(0, 200)}`);
  if (FORBIDDEN_NUMBER.test(json)) {
    report.add("forbidden-number", json.slice(0, 200));
  }
  const removedId =
    m.type === "token.removed"
      ? (message as { tokenId: string }).tokenId
      : m.type === "drawing.removed"
        ? (message as { drawingId: string }).drawingId
        : undefined;
  for (const secret of ctx.secrets) {
    if (ctx.allowed.has(secret)) continue;
    if (!json.includes(JSON.stringify(secret))) continue;
    const legitRemoval = removedId === secret && ctx.visibleBefore.has(secret);
    if (!legitRemoval)
      report.add("secret", `${secret} in ${json.slice(0, 200)}`);
  }
}

/** A report a test can build without running the battery. */
export const newReport = () => new Report();

// ---------------------------------------------------------------------------
// The battery
// ---------------------------------------------------------------------------

export interface BatteryStats {
  sequences: number;
  steps: number;
  gmMessages: number;
  publicMessages: number;
  /** Game master messages of steps that sent nothing to the table. */
  hiddenMessages: number;
  /** How often each kind of transition happened, to show the battery covered it. */
  transitions: Record<Transition, number>;
}

type Transition =
  | "addHidden"
  | "addVisible"
  | "hideVisible"
  | "showHidden"
  | "hideAndRename"
  | "changeHidden"
  | "privateOnlyChange"
  | "removeHiddenNeverSeen"
  | "removeHiddenSeen"
  | "removeVisible"
  | "drawingHide"
  | "drawingShow"
  | "drawingChangeHidden";

const emptyTransitions = (): Record<Transition, number> => ({
  addHidden: 0,
  addVisible: 0,
  hideVisible: 0,
  showHidden: 0,
  hideAndRename: 0,
  changeHidden: 0,
  privateOnlyChange: 0,
  removeHiddenNeverSeen: 0,
  removeHiddenSeen: 0,
  removeVisible: 0,
  drawingHide: 0,
  drawingShow: 0,
  drawingChangeHidden: 0,
});

function countTransitions(
  before: BoardScene,
  after: BoardScene,
  seen: Set<string>,
  out: Record<Transition, number>,
) {
  const old = new Map(before.tokens.map((t) => [t.id, t]));
  const now = new Map(after.tokens.map((t) => [t.id, t]));
  for (const [id, t] of now) {
    const p = old.get(id);
    if (!p) out[t.hidden ? "addHidden" : "addVisible"] += 1;
    else if (!p.hidden && t.hidden)
      out[p.name !== t.name ? "hideAndRename" : "hideVisible"] += 1;
    else if (p.hidden && !t.hidden) out.showHidden += 1;
    else if (p.hidden && canonical(p) !== canonical(t)) out.changeHidden += 1;
    else if (
      !p.hidden &&
      p.characterId !== t.characterId &&
      canonical({ ...p, characterId: null, updatedAt: 0 }) ===
        canonical({ ...t, characterId: null, updatedAt: 0 })
    )
      out.privateOnlyChange += 1;
  }
  for (const [id, p] of old) {
    if (now.has(id)) continue;
    if (!p.hidden) out.removeVisible += 1;
    else out[seen.has(id) ? "removeHiddenSeen" : "removeHiddenNeverSeen"] += 1;
  }
  const oldD = new Map(before.drawings.map((d) => [d.id, d]));
  for (const d of after.drawings) {
    const p = oldD.get(d.id);
    if (!p) continue;
    if (!p.hidden && d.hidden) out.drawingHide += 1;
    else if (p.hidden && !d.hidden) out.drawingShow += 1;
    else if (p.hidden && canonical(p) !== canonical(d))
      out.drawingChangeHidden += 1;
  }
}

interface Run {
  /** Public streams per base step, serialized, for the same-story comparison. */
  player: string[];
  display: string[];
  snapshots: string[];
}

function execute(
  impl: BoardImpl,
  start: ModelScene,
  steps: Step[],
  names: Sentinels,
  report: Report,
  stats: BatteryStats,
  clockStart: number,
): Run {
  let scene = start;
  let seq: AudienceSeq = INITIAL_AUDIENCE_SEQ;
  const clients = {
    player: new PublicClient(impl.snapshot(start, "player", 0)),
    display: new PublicClient(impl.snapshot(start, "display", 0)),
  };
  let gmSeq = 0;
  const run: Run = { player: [], display: [], snapshots: [] };
  const pending = { player: [] as string[], display: [] as string[] };
  let clock = clockStart;

  for (const step of steps) {
    clock += 1;
    const before = scene;
    const after = apply(scene, step.action, clock);
    scene = after;
    stats.steps += 1;
    countTransitions(before, after, clients.player.everSeen, stats.transitions);

    const change = impl.diff(before, after, seq, { shown: true });
    const secrets = names.all;
    const allowed = publicStrings(after);
    const visibleBefore = publicStrings(before);
    const ctx = {
      roomId: after.roomId,
      sceneId: after.id,
      secrets,
      allowed,
      visibleBefore,
    };

    for (const event of change.messages.gm) {
      if (!GmBoardEventSchema.safeParse(event).success) {
        report.add("schema", `gm ${JSON.stringify(event).slice(0, 200)}`);
      }
      const e = event as GmBoardEvent;
      if (e.seq !== gmSeq + 1) report.add("gap", `gm ${e.seq} after ${gmSeq}`);
      gmSeq = e.seq;
    }
    stats.gmMessages += change.messages.gm.length;

    for (const audience of ["player", "display"] as const) {
      const client = clients[audience];
      for (const event of change.messages[audience]) {
        checkPublicMessage(event, ctx, report);
        client.apply(event, report);
        pending[audience].push(JSON.stringify(event));
      }
      stats.publicMessages += change.messages[audience].length;
      if (client.seq !== change.seq[audience]) {
        report.add("seq-mismatch", `${audience} ${client.seq}`);
      }
      if (stateKey(client.state) !== stateKey(expectedPublic(after))) {
        report.add("replay", `${audience} after ${step.action.kind}`);
      }
    }
    if (
      change.messages.player.length === 0 &&
      change.messages.display.length === 0
    ) {
      stats.hiddenMessages += change.messages.gm.length;
    }

    // Non-interference: nothing hidden and no game master field may shape the output.
    const stripped = impl.diff(strip(before), strip(after), seq, {
      shown: true,
    });
    for (const audience of ["player", "display"] as const) {
      if (
        JSON.stringify(stripped.messages[audience]) !==
          JSON.stringify(change.messages[audience]) ||
        stripped.seq[audience] !== change.seq[audience]
      ) {
        report.add("interference", `${audience} after ${step.action.kind}`);
      }
    }
    seq = change.seq;

    if (step.base !== null) {
      const snapshot = impl.snapshot(after, "player", seq.player);
      checkPublicMessage(
        snapshot,
        { ...ctx, visibleBefore: new Set() },
        report,
      );
      const s = snapshot.scene as {
        tokens: Record<string, unknown>[];
        drawings: Record<string, unknown>[];
      } & Record<string, unknown>;
      const fromSnapshot: PublicState = {
        fields: {
          mapAssetId: s.mapAssetId,
          viewRect: s.viewRect,
          gridSize: s.gridSize,
          gridOffsetX: s.gridOffsetX,
          gridOffsetY: s.gridOffsetY,
          gridVisible: s.gridVisible,
        },
        tokens: new Map(s.tokens.map((t) => [String(t.id), t])),
        drawings: new Map(s.drawings.map((d) => [String(d.id), d])),
      };
      if (
        stateKey(fromSnapshot) !== stateKey(expectedPublic(after)) ||
        s.tokens.length !== fromSnapshot.tokens.size ||
        s.drawings.length !== fromSnapshot.drawings.size
      ) {
        report.add("snapshot-content", JSON.stringify(snapshot).slice(0, 200));
      }
      run.snapshots.push(JSON.stringify(snapshot));
      run.player.push(pending.player.join("\n"));
      run.display.push(pending.display.join("\n"));
      pending.player = [];
      pending.display = [];
    }
  }
  return run;
}

export interface BatteryOptions {
  seed: number;
  sequences: number;
  length: number;
}

export interface BatteryResult {
  violations: number;
  byKind: Partial<Record<ViolationKind, number>>;
  examples: string[];
  stats: BatteryStats;
}

/** Runs the battery against `impl`. Never throws on a leak: it reports it. */
export function runBattery(
  impl: BoardImpl,
  options: BatteryOptions,
): BatteryResult {
  const report = new Report();
  const stats: BatteryStats = {
    sequences: 0,
    steps: 0,
    gmMessages: 0,
    publicMessages: 0,
    hiddenMessages: 0,
    transitions: emptyTransitions(),
  };
  for (let i = 0; i < options.sequences; i++) {
    const rng = seededRandom(options.seed + i);
    const names = new Sentinels();
    const { steps, start } = baseSequence(rng, names, options.length);
    const variant = variantSequence(rng, names, steps, start);
    const a = execute(impl, start, steps, names, report, stats, CLOCK_BASE);
    const b = execute(
      impl,
      start,
      variant,
      names,
      report,
      stats,
      CLOCK_BASE + 500_000,
    );
    stats.sequences += 1;
    for (let k = 0; k < a.snapshots.length; k++) {
      if (
        a.player[k] !== b.player[k] ||
        a.display[k] !== b.display[k] ||
        a.snapshots[k] !== b.snapshots[k]
      ) {
        report.add("same-story", `sequence ${i}, step ${k}`);
        break;
      }
    }
  }
  return {
    violations: report.total,
    byKind: Object.fromEntries(report.counts),
    examples: report.examples,
    stats,
  };
}
