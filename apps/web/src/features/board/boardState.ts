import type {
  GmDrawing,
  GmToken,
  ProtocolMessage,
  PublicDrawing,
  PublicToken,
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
  gridSize: number;
  gridOffsetX: number;
  gridOffsetY: number;
  tokens: BoardToken[];
  drawings: BoardDrawing[];
}

export interface BoardState {
  /** The scene on screen, or none yet (or `board.empty`). */
  scene: BoardScene | null;
  /** Game master: which scene is on the table (`undefined` until told). */
  shownSceneId: string | null | undefined;
}

export const EMPTY_BOARD: BoardState = {
  scene: null,
  shownSceneId: undefined,
};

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
      return withScene(state, {
        sceneId: message.sceneId,
        seq: message.seq,
        ...("name" in scene
          ? { name: scene.name, revision: scene.revision }
          : {}),
        mapAssetId: scene.mapAssetId,
        gridSize: scene.gridSize,
        gridOffsetX: scene.gridOffsetX,
        gridOffsetY: scene.gridOffsetY,
        tokens: scene.tokens,
        drawings: scene.drawings,
      });
    }
    case "board.empty":
      return { state: { ...state, scene: null }, resync: false };
    case "scene.shown":
      return {
        state: { ...state, shownSceneId: message.sceneId },
        resync: false,
      };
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
      // scene.created (the list of scenes is F4-7), pongs, intents echoed, unknown types.
      return same(state);
  }
}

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
        gridSize: fields.gridSize,
        gridOffsetX: fields.gridOffsetX,
        gridOffsetY: fields.gridOffsetY,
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
