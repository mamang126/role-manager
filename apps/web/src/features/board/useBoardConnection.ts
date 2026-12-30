import type {
  BoardRejectionReason,
  SceneCreateIntent,
  SceneDuplicateIntent,
  SceneRemoveIntent,
  SceneReorderIntent,
  SceneShowIntent,
  SceneUpdateIntent,
} from "@role-manager/protocol";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  applyBoardMessage,
  EMPTY_BOARD,
  selectScene,
  type BoardState,
} from "./boardState";
import {
  createBoardConnection,
  type BoardAudience,
  type BoardConnection,
  type BoardConnectionStatus,
} from "./connection";

/** What the game master asks of the list of scenes. Each one is an intent for the server. */
export interface SceneActions {
  /** Prepare this scene: its snapshot arrives and it is the one the canvas edits. */
  select(sceneId: string): void;
  create(name: string): void;
  duplicate(sceneId: string, name?: string): void;
  /** Moves a scene one place up (-1) or down (1) in the order. */
  move(sceneId: string, step: -1 | 1): void;
  remove(sceneId: string): void;
  /** Puts a scene on the table, or nothing with `null`. */
  show(sceneId: string | null): void;
  /**
   * Changes the map or the grid of a scene. Returns the request id, to match the answer
   * with, or `null` if nothing was sent (the scene is not the one held, or no connection).
   */
  updateScene(
    sceneId: string,
    changes: Pick<
      SceneUpdateIntent,
      "mapAssetId" | "gridSize" | "gridOffsetX" | "gridOffsetY"
    >,
  ): string | null;
}

/** The server's answer to the last change sent. */
export interface BoardAnswer {
  requestId: string;
  reason?: BoardRejectionReason;
}

let counter = 0;
const newRequestId = () =>
  `w${Date.now().toString(36)}${(counter++).toString(36)}`;

/**
 * The scene of a room as the server sends it. Every message goes through the pure reducer;
 * a gap in the numbering asks the server for the scene again. Reconnects by itself.
 */
export function useBoardConnection(
  audience: BoardAudience,
  roomId: string | undefined,
) {
  const [state, setState] = useState<BoardState>(EMPTY_BOARD);
  const [status, setStatus] = useState<BoardConnectionStatus>("connecting");
  const [answer, setAnswer] = useState<BoardAnswer>();
  const current = useRef(state);
  const connectionRef = useRef<BoardConnection | undefined>(undefined);
  /** Scenes the game master just asked for: when accepted, the new one is selected. */
  const wanted = useRef(new Set<string>());

  const apply = useCallback((next: BoardState) => {
    current.current = next;
    setState(next);
  }, []);

  useEffect(() => {
    // The game master needs a room; without one there is nothing to watch.
    if (audience === "gm" && !roomId) return;
    current.current = EMPTY_BOARD;
    setState(EMPTY_BOARD);
    setStatus("connecting");
    wanted.current.clear();

    const connection = createBoardConnection({
      audience,
      roomId,
      onStatus: setStatus,
      getSceneId: () => current.current.selectedSceneId,
      onMessage: (message) => {
        if (message.type === "board.accepted")
          setAnswer({ requestId: message.requestId });
        else if (message.type === "board.rejected")
          setAnswer({ requestId: message.requestId, reason: message.reason });
        const update = applyBoardMessage(current.current, message);
        if (update.state !== current.current) apply(update.state);
        if (
          message.type === "board.accepted" &&
          wanted.current.delete(message.requestId)
        ) {
          apply(selectScene(current.current, message.sceneId));
          connection.requestSync();
        } else if (message.type === "board.rejected") {
          wanted.current.delete(message.requestId);
        }
        if (update.resync) connection.requestSync();
      },
    });
    connectionRef.current = connection;
    const onOnline = () => connection.retryNow();
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("online", onOnline);
      connection.stop();
      connectionRef.current = undefined;
    };
  }, [audience, roomId, apply]);

  const actions: SceneActions = {
    select(sceneId) {
      const next = selectScene(current.current, sceneId);
      if (next === current.current) return;
      apply(next);
      connectionRef.current?.requestSync();
    },
    create(name) {
      if (!roomId) return;
      const requestId = newRequestId();
      const intent: SceneCreateIntent = {
        type: "scene.create",
        roomId,
        requestId,
        name,
      };
      wanted.current.add(requestId);
      if (!connectionRef.current?.send(intent))
        wanted.current.delete(requestId);
    },
    duplicate(sceneId, name) {
      const scene = current.current.scene;
      // The revision to send is the one of the scene held; another scene is asked for first.
      if (
        !roomId ||
        scene?.sceneId !== sceneId ||
        scene.revision === undefined
      ) {
        return;
      }
      const requestId = newRequestId();
      const intent: SceneDuplicateIntent = {
        type: "scene.duplicate",
        roomId,
        sceneId,
        requestId,
        expectedRevision: scene.revision,
        ...(name ? { name } : {}),
      };
      wanted.current.add(requestId);
      if (!connectionRef.current?.send(intent))
        wanted.current.delete(requestId);
    },
    move(sceneId, step) {
      if (!roomId) return;
      const ids = current.current.scenes.map((s) => s.id);
      const from = ids.indexOf(sceneId);
      const to = from + step;
      if (from < 0 || to < 0 || to >= ids.length) return;
      ids.splice(to, 0, ...ids.splice(from, 1));
      const intent: SceneReorderIntent = {
        type: "scene.reorder",
        roomId,
        requestId: newRequestId(),
        sceneIds: ids,
      };
      connectionRef.current?.send(intent);
    },
    remove(sceneId) {
      const scene = current.current.scene;
      if (
        !roomId ||
        scene?.sceneId !== sceneId ||
        scene.revision === undefined
      ) {
        return;
      }
      const intent: SceneRemoveIntent = {
        type: "scene.remove",
        roomId,
        sceneId,
        requestId: newRequestId(),
        expectedRevision: scene.revision,
      };
      connectionRef.current?.send(intent);
    },
    show(sceneId) {
      if (!roomId) return;
      const intent: SceneShowIntent = {
        type: "scene.show",
        roomId,
        sceneId,
        requestId: newRequestId(),
      };
      connectionRef.current?.send(intent);
    },
    updateScene(sceneId, changes) {
      const scene = current.current.scene;
      if (
        !roomId ||
        scene?.sceneId !== sceneId ||
        scene.revision === undefined
      ) {
        return null;
      }
      const requestId = newRequestId();
      const intent: SceneUpdateIntent = {
        type: "scene.update",
        roomId,
        sceneId,
        requestId,
        expectedRevision: scene.revision,
        ...changes,
      };
      return connectionRef.current?.send(intent) ? requestId : null;
    },
  };

  return { state, status, actions, answer };
}
