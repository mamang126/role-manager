import type {
  GmDrawing,
  GmDungeon,
  GmScene,
  GmToken,
  MapPlace,
  ProtocolMessage,
  PublicDrawing,
  PublicDungeon,
  PublicScene,
  PublicToken,
  ViewRect,
} from "@role-manager/protocol";

/*
 * What the board holds and how it changes (F4-6). Pure: no React, no sockets. The client
 * applies what the server sends and filters nothing: the server already decided what each
 * audience may see (D-64). A game master scene carries `hidden` and `revision`; a public one
 * does not, and nothing here invents them.
 */

export interface BoardToken extends PublicToken {
  /** Only in the game master view. */
  hidden?: GmToken["hidden"];
  characterId?: GmToken["characterId"];
  monsterId?: GmToken["monsterId"];
}

export interface BoardDrawing extends PublicDrawing {
  /** Only in the game master view. */
  hidden?: GmDrawing["hidden"];
}

export interface BoardScene {
  sceneId: string;
  /** Number of the last numbered event applied, in this audience's own count. */
  seq: number;
  /** Game master view only. */
  name?: string;
  /** Game master view only: the revision to send as `expectedRevision`. */
  revision?: number;
  mapAssetId: string | null;
  /** The zone of the map the screen shows; `null` is the whole map. */
  viewRect: ViewRect | null;
  gridSize: number;
  gridOffsetX: number;
  gridOffsetY: number;
  gridVisible: boolean;
  /** A generated dungeon, whole: game master view only. */
  gmDungeon?: GmDungeon | undefined;
  /** What players and screens see of a generated dungeon. */
  dungeon?: PublicDungeon | undefined;
  /** The places of a kingdom map: game master view only. */
  places?: MapPlace[] | undefined;
  tokens: BoardToken[];
  drawings: BoardDrawing[];
}

/** A scene in the game master's list. */
export interface SceneListItem {
  id: string;
  name: string;
  /** The scene it hangs from, and the place of it that it is the map of. */
  parentId?: string | undefined;
  placeId?: number | undefined;
}

export interface BoardState {
  /** The scene on screen, or none yet (or `board.empty`). */
  scene: BoardScene | null;
  /** Game master: which scene is on the table (`undefined` until told). */
  shownSceneId: string | null | undefined;
  /** Game master: the scenes of the room, in order. Empty for a display. */
  scenes: SceneListItem[];
  /**
   * Game master: the scene being prepared. Snapshots of other scenes are ignored, so what
   * someone else edits does not pull this view away. Always `null` for a display.
   */
  selectedSceneId: string | null;
}

export const EMPTY_BOARD: BoardState = {
  scene: null,
  shownSceneId: undefined,
  scenes: [],
  selectedSceneId: null,
};

/** The game master picks a scene to prepare. The caller asks the server for its snapshot. */
export function selectScene(state: BoardState, sceneId: string): BoardState {
  if (state.selectedSceneId === sceneId) return state;
  return {
    ...state,
    selectedSceneId: sceneId,
    scene: state.scene?.sceneId === sceneId ? state.scene : null,
  };
}

/** After the selected scene goes away: the one on the table, else the first. */
function fallbackSelection(
  scenes: SceneListItem[],
  shownSceneId: string | null | undefined,
): string | null {
  const shown = scenes.find((s) => s.id === shownSceneId);
  return (shown ?? scenes[0])?.id ?? null;
}

export interface BoardUpdate {
  state: BoardState;
  /** The numbering has a gap or the server says we are stale: ask for `board.sync`. */
  resync: boolean;
}

const same = (state: BoardState): BoardUpdate => ({ state, resync: false });

function withScene(state: BoardState, scene: BoardScene): BoardUpdate {
  return { state: { ...state, scene }, resync: false };
}

/** Replaces the element with the same id, or appends it. Others keep their identity. */
function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const index = list.findIndex((entry) => entry.id === item.id);
  if (index < 0) return [...list, item];
  return list.map((entry, i) => (i === index ? item : entry));
}

function without<T extends { id: string }>(list: T[], id: string): T[] {
  return list.some((entry) => entry.id === id)
    ? list.filter((entry) => entry.id !== id)
    : list;
}

/** Where a drag-in-progress or a final position lands; keeps the identity if nothing moves. */
function moved(list: BoardToken[], id: string, x: number, y: number) {
  const token = list.find((entry) => entry.id === id);
  if (!token || (token.x === x && token.y === y)) return list;
  return list.map((entry) => (entry === token ? { ...entry, x, y } : entry));
}

/**
 * Applies one message from the server. Anything not about the board, an unknown type, or an
 * event for a scene that is not on screen leaves the state as it is. A numbered event must
 * be the next one: a repeat is dropped, and a gap asks for the whole scene again.
 */
export function applyBoardMessage(
  state: BoardState,
  message: ProtocolMessage,
): BoardUpdate {
  switch (message.type) {
    case "scene.snapshot": {
      const { scene } = message;
      const isGm = "name" in scene;
      if (
        isGm &&
        state.selectedSceneId !== null &&
        state.selectedSceneId !== message.sceneId
      ) {
        return same(state);
      }
      return withScene(
        isGm ? { ...state, selectedSceneId: message.sceneId } : state,
        {
          sceneId: message.sceneId,
          seq: message.seq,
          ...("name" in scene
            ? { name: scene.name, revision: scene.revision }
            : {}),
          mapAssetId: scene.mapAssetId,
          viewRect: scene.viewRect,
          gridSize: scene.gridSize,
          gridOffsetX: scene.gridOffsetX,
          gridOffsetY: scene.gridOffsetY,
          gridVisible: scene.gridVisible,
          ...dungeonOf(scene),
          places: placesOf(scene),
          tokens: scene.tokens,
          drawings: scene.drawings,
        },
      );
    }
    case "board.empty":
      return { state: { ...state, scene: null }, resync: false };
    case "scene.shown": {
      const next = { ...state, shownSceneId: message.sceneId };
      // Nothing on the table and nothing chosen yet: prepare the first scene.
      if (message.sceneId === null && state.selectedSceneId === null) {
        const first = fallbackSelection(state.scenes, null);
        if (first !== null) {
          return { state: { ...next, selectedSceneId: first }, resync: true };
        }
      }
      return { state: next, resync: false };
    }
    case "scene.list":
      return { state: { ...state, scenes: message.scenes }, resync: false };
    case "scene.created": {
      if (state.scenes.some((s) => s.id === message.sceneId))
        return same(state);
      const { name, parentId, placeId } = message.scene;
      const item = { id: message.sceneId, name, parentId, placeId };
      return {
        state: { ...state, scenes: [...state.scenes, item] },
        resync: false,
      };
    }
    case "scene.reordered": {
      const byId = new Map(state.scenes.map((s) => [s.id, s]));
      const ordered = message.sceneIds.flatMap((id) => byId.get(id) ?? []);
      // A list that does not match ours: ours is stale, ask for the real one.
      if (
        ordered.length !== message.sceneIds.length ||
        ordered.length !== state.scenes.length
      ) {
        return { state, resync: true };
      }
      return { state: { ...state, scenes: ordered }, resync: false };
    }
    case "scene.removed": {
      // What hung from it is left on its own.
      const scenes = state.scenes
        .filter((s) => s.id !== message.sceneId)
        .map((s) =>
          s.parentId === message.sceneId ? { id: s.id, name: s.name } : s,
        );
      const shownSceneId =
        state.shownSceneId === message.sceneId ? null : state.shownSceneId;
      if (state.selectedSceneId !== message.sceneId) {
        return { state: { ...state, scenes, shownSceneId }, resync: false };
      }
      const selectedSceneId = fallbackSelection(scenes, shownSceneId);
      return {
        state: { ...state, scenes, shownSceneId, selectedSceneId, scene: null },
        resync: selectedSceneId !== null,
      };
    }
    case "board.accepted": {
      const { scene } = state;
      if (!scene || scene.sceneId !== message.sceneId) return same(state);
      if (scene.revision === message.revision) return same(state);
      return withScene(state, { ...scene, revision: message.revision });
    }
    case "board.rejected":
      // A stale change: what we hold may be old too.
      return { state, resync: message.reason === "conflict" };
    case "token.dragged": {
      const { scene } = state;
      if (!scene || scene.sceneId !== message.sceneId) return same(state);
      const tokens = moved(scene.tokens, message.tokenId, message.x, message.y);
      return tokens === scene.tokens
        ? same(state)
        : withScene(state, { ...scene, tokens });
    }
    case "scene.updated":
    case "token.created":
    case "token.updated":
    case "token.removed":
    case "drawing.created":
    case "drawing.updated":
    case "drawing.removed":
      return applyNumbered(state, message);
    default:
      // Pongs, intents echoed, unknown types.
      return same(state);
  }
}

/** The dungeon of a message, in the field of the view it belongs to. */
function dungeonOf({
  dungeon,
}: {
  dungeon?: GmScene["dungeon"] | PublicScene["dungeon"];
}): Pick<BoardScene, "gmDungeon" | "dungeon"> {
  if (!dungeon) return { gmDungeon: undefined, dungeon: undefined };
  return "data" in dungeon
    ? { gmDungeon: dungeon, dungeon: undefined }
    : { gmDungeon: undefined, dungeon };
}

/** The places of a message; only the game master's view has them. */
const placesOf = (scene: object): MapPlace[] | undefined =>
  "places" in scene ? (scene.places as MapPlace[] | undefined) : undefined;

type NumberedMessage = Extract<
  ProtocolMessage,
  {
    type:
      | "scene.updated"
      | "token.created"
      | "token.updated"
      | "token.removed"
      | "drawing.created"
      | "drawing.updated"
      | "drawing.removed";
  }
>;

function applyNumbered(
  state: BoardState,
  message: NumberedMessage,
): BoardUpdate {
  const { scene } = state;
  // Numbered events say nothing without the scene they continue.
  if (!scene) return { state, resync: true };
  if (scene.sceneId !== message.sceneId) return same(state);
  if (message.seq <= scene.seq) return same(state);
  if (message.seq !== scene.seq + 1) return { state, resync: true };

  const base = { ...scene, seq: message.seq };
  switch (message.type) {
    case "scene.updated": {
      const { scene: fields } = message;
      return withScene(state, {
        ...base,
        ...("name" in fields ? { name: fields.name } : {}),
        mapAssetId: fields.mapAssetId,
        viewRect: fields.viewRect,
        gridSize: fields.gridSize,
        gridOffsetX: fields.gridOffsetX,
        gridOffsetY: fields.gridOffsetY,
        gridVisible: fields.gridVisible,
        ...dungeonOf(fields),
        places: placesOf(fields),
      });
    }
    case "token.created":
    case "token.updated":
      return withScene(state, {
        ...base,
        tokens: upsert<BoardToken>(scene.tokens, message.token),
      });
    case "token.removed":
      return withScene(state, {
        ...base,
        tokens: without(scene.tokens, message.tokenId),
      });
    case "drawing.created":
    case "drawing.updated":
      return withScene(state, {
        ...base,
        drawings: upsert<BoardDrawing>(scene.drawings, message.drawing),
      });
    case "drawing.removed":
      return withScene(state, {
        ...base,
        drawings: without(scene.drawings, message.drawingId),
      });
  }
}
