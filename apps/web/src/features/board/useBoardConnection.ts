import type {
  BoardRejectionReason,
  SceneCreateIntent,
  SceneDuplicateIntent,
  SceneRemoveIntent,
  SceneReorderIntent,
  SceneShowIntent,
  SceneUpdateIntent,
} from "@role-manager/protocol";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  applyBoardMessage,
  EMPTY_BOARD,
  selectScene,
  type BoardScene,
  type BoardState,
} from "./boardState";
import {
  createBoardConnection,
  type BoardAudience,
  type BoardConnection,
  type BoardConnectionStatus,
} from "./connection";
import {
  EMPTY_OUTBOX,
  applyChanges,
  confirmAdd,
  enqueue,
  markSent,
  nextToSend,
  pendingId,
  reject,
  settle,
  toIntent,
  type Change,
  type Outbox,
} from "./tokenOutbox";
import {
  inverseOp,
  popUndo,
  pushUndo,
  remapToken,
  undoEntryFor,
  type NewToken,
  type TokenChanges,
  type TokenOp,
  type UndoStack,
} from "./tokenUndo";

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

/** What the game master asks of the tokens of the scene being prepared (F4-8). */
export interface TokenActions {
  add(token: NewToken): void;
  move(tokenId: string, x: number, y: number): void;
  update(tokenId: string, changes: TokenChanges): void;
  remove(tokenId: string): void;
  /** A position while dragging: relayed, not saved. At most 20 a second leave. */
  drag(tokenId: string, x: number, y: number): void;
  /** Undoes the last action on tokens. Waits for the ones still on their way. */
  undo(): void;
}

/** What went wrong with a change, to be told in words. `id` changes with every notice. */
export interface TokenNotice {
  id: number;
  reason: BoardRejectionReason | "notConnected" | "lost";
}

/** A change that gets no answer in this time was probably dropped by the server's limits. */
export const ACK_TIMEOUT_MS = 4000;
/** Two relayed drag positions of one token are at least this far apart (20 a second). */
export const DRAG_SEND_MS = 55;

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
  // Token changes waiting for the server (F4-8), the undo stack and what to tell the user.
  const [outbox, setOutboxState] = useState<Outbox>(EMPTY_OUTBOX);
  const outboxRef = useRef<Outbox>(EMPTY_OUTBOX);
  const undoRef = useRef<UndoStack>([]);
  const [undoDepth, setUndoDepth] = useState(0);
  const deferredUndos = useRef(0);
  const ackTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastDrag = useRef(new Map<string, number>());
  const [notice, setNotice] = useState<TokenNotice>();
  const noticeCount = useRef(0);

  const setOutbox = useCallback((next: Outbox) => {
    outboxRef.current = next;
    setOutboxState(next);
  }, []);
  const setUndo = useCallback((next: UndoStack) => {
    undoRef.current = next;
    setUndoDepth(next.length);
  }, []);
  const tell = useCallback((reason: TokenNotice["reason"]) => {
    noticeCount.current += 1;
    setNotice({ id: noticeCount.current, reason });
  }, []);
  const stopAckTimer = useCallback(() => {
    clearTimeout(ackTimer.current);
    ackTimer.current = undefined;
  }, []);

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
    outboxRef.current = EMPTY_OUTBOX;
    setOutboxState(EMPTY_OUTBOX);
    undoRef.current = [];
    setUndoDepth(0);

    const connection = createBoardConnection({
      audience,
      roomId,
      onStatus: (next) => {
        setStatus(next);
        // What was waiting for an answer will not get one on a new connection.
        if (next !== "connected" && outboxRef.current.length > 0) {
          stopAckTimer();
          setOutbox(EMPTY_OUTBOX);
          tell("notConnected");
        }
      },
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
        if (
          message.type === "token.created" &&
          "hidden" in message.token &&
          outboxRef.current.length > 0
        ) {
          setOutbox(confirmAdd(outboxRef.current, message.token));
        } else if (message.type === "board.accepted") {
          onAccepted(message.requestId);
        } else if (message.type === "board.rejected") {
          onRejected(message.requestId, message.reason);
        }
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audience, roomId, apply]);

  // Another scene: what was on its way or could be undone belonged to the old one.
  const sceneKey = state.scene?.sceneId;
  useEffect(() => {
    stopAckTimer();
    setOutbox(EMPTY_OUTBOX);
    setUndo([]);
    deferredUndos.current = 0;
  }, [sceneKey, setOutbox, setUndo, stopAckTimer]);

  // ---------------------------------------------------------------------------
  // Tokens (F4-8). One change travels at a time, because each needs the revision the
  // previous one produced. What is on screen is the confirmed scene plus what waits.
  // ---------------------------------------------------------------------------

  /** Sends the first change that waits, if none is in flight. */
  function pump() {
    const next = nextToSend(outboxRef.current);
    if (!next) return;
    const scene = current.current.scene;
    const connection = connectionRef.current;
    const sent =
      roomId !== undefined &&
      connection !== undefined &&
      scene?.sceneId === next.sceneId &&
      scene.revision !== undefined &&
      connection.send(toIntent(next, roomId, scene.revision));
    if (!sent) {
      setOutbox(EMPTY_OUTBOX);
      tell("notConnected");
      return;
    }
    setOutbox(markSent(outboxRef.current, next.requestId, Date.now()));
    stopAckTimer();
    ackTimer.current = setTimeout(() => {
      ackTimer.current = undefined;
      if (outboxRef.current.length === 0) return;
      // No answer: the message may have been dropped. Show what the server has.
      setOutbox(EMPTY_OUTBOX);
      tell("lost");
      connectionRef.current?.requestSync();
    }, ACK_TIMEOUT_MS);
  }

  function afterSettled() {
    pump();
    if (outboxRef.current.length === 0 && deferredUndos.current > 0) {
      deferredUndos.current -= 1;
      runUndo();
    }
  }

  function onAccepted(requestId: string) {
    const { outbox: rest, change } = settle(outboxRef.current, requestId);
    if (!change) return;
    stopAckTimer();
    setOutbox(rest);
    if (change.op.kind === "add" && change.confirmedId !== undefined) {
      if (change.replaces !== undefined) {
        // A removed token came back under a new id: older entries must follow it.
        setUndo(
          remapToken(undoRef.current, change.replaces, change.confirmedId),
        );
      } else if (!change.isUndo) {
        setUndo(
          pushUndo(undoRef.current, {
            kind: "add",
            tokenId: change.confirmedId,
          }),
        );
      }
    } else if (!change.isUndo && change.undo) {
      setUndo(pushUndo(undoRef.current, change.undo));
    }
    afterSettled();
  }

  function onRejected(requestId: string, reason: BoardRejectionReason) {
    const { outbox: rest, dropped } = reject(
      outboxRef.current,
      requestId,
      reason,
    );
    if (dropped.length === 0) return;
    stopAckTimer();
    // Dropped from the list means no longer drawn: the screen is back to the server's state.
    setOutbox(rest);
    tell(reason);
    afterSettled();
  }

  function submit(
    op: TokenOp,
    extra: { isUndo?: boolean; replaces?: string } = {},
  ) {
    const scene = current.current.scene;
    if (
      !scene ||
      scene.revision === undefined ||
      !connectionRef.current ||
      scene.sceneId !== current.current.selectedSceneId
    ) {
      tell("notConnected");
      return;
    }
    setNotice(undefined);
    const requestId = newRequestId();
    const shown = applyChanges(scene.tokens, outboxRef.current, scene.sceneId);
    const placed: TokenOp =
      op.kind === "add" ? { ...op, tempId: pendingId(requestId) } : op;
    const change: Change = {
      requestId,
      sceneId: scene.sceneId,
      op: placed,
      undo: extra.isUndo
        ? null
        : undoEntryFor(
            placed,
            "tokenId" in placed
              ? shown.find((t) => t.id === placed.tokenId)
              : undefined,
          ),
      isUndo: extra.isUndo ?? false,
      ...(extra.replaces !== undefined ? { replaces: extra.replaces } : {}),
    };
    setOutbox(enqueue(outboxRef.current, change));
    pump();
  }

  function runUndo() {
    const popped = popUndo(undoRef.current);
    if (!popped) return;
    setUndo(popped.stack);
    submit(inverseOp(popped.entry, ""), {
      isUndo: true,
      ...(popped.entry.kind === "remove"
        ? { replaces: popped.entry.token.id }
        : {}),
    });
  }

  const tokens: TokenActions = {
    add: (token) => submit({ kind: "add", tempId: "", token }),
    move: (tokenId, x, y) => submit({ kind: "move", tokenId, x, y }),
    update: (tokenId, changes) => submit({ kind: "update", tokenId, changes }),
    remove: (tokenId) => submit({ kind: "remove", tokenId }),
    drag(tokenId, x, y) {
      const scene = current.current.scene;
      if (!roomId || !scene) return;
      const at = Date.now();
      const last = lastDrag.current.get(tokenId) ?? 0;
      if (at - last < DRAG_SEND_MS) return;
      lastDrag.current.set(tokenId, at);
      connectionRef.current?.send({
        type: "token.drag",
        roomId,
        sceneId: scene.sceneId,
        tokenId,
        x,
        y,
      });
    },
    undo() {
      if (outboxRef.current.length > 0) {
        // The last action has not been saved yet: undo it once it is, not the one before.
        deferredUndos.current += 1;
        return;
      }
      runUndo();
    },
  };

  /** The scene as it should be drawn: the server's, with what waits for an answer on top. */
  const scene: BoardScene | null = useMemo(
    () =>
      state.scene && outbox.length > 0
        ? {
            ...state.scene,
            tokens: applyChanges(
              state.scene.tokens,
              outbox,
              state.scene.sceneId,
            ),
          }
        : state.scene,
    [state.scene, outbox],
  );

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

  return {
    state,
    scene,
    status,
    actions,
    tokens,
    answer,
    notice,
    canUndo: undoDepth > 0,
  };
}
