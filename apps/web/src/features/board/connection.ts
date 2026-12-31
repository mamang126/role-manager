import {
  CLOSE_CODES,
  HEARTBEAT_INTERVAL_MS,
  parseIncomingMessage,
  type BoardSyncIntent,
  type ProtocolMessage,
} from "@role-manager/protocol";

export type BoardAudience = "gm" | "display";

/**
 * `reconnecting`: the first failures after a drop. `offline`: it keeps failing; it still
 * tries, slowly. `denied`: the server closed it for good (removed, revoked, session over).
 */
export type BoardConnectionStatus =
  "connecting" | "connected" | "reconnecting" | "offline" | "denied";

export const FIRST_DELAY_MS = 500;
export const MAX_DELAY_MS = 8000;
/** Failures in a row before the status goes from reconnecting to offline. */
export const OFFLINE_AFTER = 3;
/** A `board.sync` that gets no scene back (messages may be dropped) is asked again after this. */
export const SYNC_TIMEOUT_MS = 3000;

/** A screen sends a `ping` this often to find out that the network went away without a close. */
export const HEARTBEAT_MS = HEARTBEAT_INTERVAL_MS;
/** If nothing at all arrives this long after a `ping`, the connection is taken as lost. */
export const HEARTBEAT_TIMEOUT_MS = 10_000;

/** Wait before retry number `attempt` (0 is the first retry): doubles, up to a limit. */
export function reconnectDelay(attempt: number): number {
  return Math.min(FIRST_DELAY_MS * 2 ** Math.max(0, attempt), MAX_DELAY_MS);
}

/** What the connection needs of a socket; a real `WebSocket` fits. */
export interface SocketLike {
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
  send(data: string): void;
  close(): void;
}

export interface BoardConnectionOptions {
  audience: BoardAudience;
  /** Needed by the game master. A display learns it from the server. */
  roomId?: string | undefined;
  /**
   * Ping the server now and then and drop a connection that stays silent. A TV that loses
   * its wifi may never be told the socket closed. On by default (F4-13): the server closes
   * a socket that stays silent, and the room sees the person as gone.
   */
  heartbeat?: boolean;
  onMessage: (message: ProtocolMessage) => void;
  /** The game master's scene to ask for when syncing; without one, the server picks. */
  getSceneId?: () => string | null | undefined;
  onStatus: (status: BoardConnectionStatus) => void;
  /** Injected in tests. */
  createSocket?: (url: string) => SocketLike;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export function boardSocketUrl(
  audience: BoardAudience,
  loc: Pick<Location, "protocol" | "host">,
): string {
  const scheme = loc.protocol === "https:" ? "wss:" : "ws:";
  return `${scheme}//${loc.host}${audience === "gm" ? "/ws" : "/ws/display"}`;
}

export interface BoardConnection {
  /** Asks for the whole scene, once at a time until it arrives. */
  requestSync(): void;
  /** Sends an intent. False, sending nothing, if the socket is not open. */
  send(intent: object): boolean;
  /** Tries now instead of waiting (the network is back). */
  retryNow(): void;
  stop(): void;
}

/**
 * The socket of a board: opens the one that fits the audience, asks for the scene, and
 * comes back by itself with a growing wait. Messages that do not parse are ignored.
 */
export function createBoardConnection(
  options: BoardConnectionOptions,
): BoardConnection {
  const {
    audience,
    onMessage,
    onStatus,
    createSocket = (url) => new WebSocket(url) as unknown as SocketLike,
    setTimer = (cb, ms) => setTimeout(cb, ms),
    clearTimer = (handle) => clearTimeout(handle as number),
  } = options;

  let roomId = options.roomId;
  let socket: SocketLike | undefined;
  const heartbeat = options.heartbeat ?? true;
  let retryTimer: unknown;
  let beatTimer: unknown;
  let silenceTimer: unknown;
  let syncTimer: unknown;
  let syncPending = false;
  let failures = 0;
  let stopped = false;
  let status: BoardConnectionStatus = "connecting";

  const setStatus = (next: BoardConnectionStatus) => {
    if (next === status) return;
    status = next;
    onStatus(next);
  };

  const clearSync = () => {
    syncPending = false;
    if (syncTimer !== undefined) clearTimer(syncTimer);
    syncTimer = undefined;
  };

  function sendSync() {
    // A display that has not heard from its room yet gets the scene when it joins.
    if (!socket || !roomId) return;
    const sceneId = options.getSceneId?.();
    const intent: BoardSyncIntent = {
      type: "board.sync",
      roomId,
      ...(sceneId ? { sceneId } : {}),
    };
    socket.send(JSON.stringify(intent));
  }

  const stopBeat = () => {
    if (beatTimer !== undefined) clearTimer(beatTimer);
    if (silenceTimer !== undefined) clearTimer(silenceTimer);
    beatTimer = undefined;
    silenceTimer = undefined;
  };

  /** Anything from the server shows the connection is alive. */
  const heard = () => {
    if (silenceTimer !== undefined) clearTimer(silenceTimer);
    silenceTimer = undefined;
  };

  function beat(ws: SocketLike) {
    beatTimer = setTimer(() => {
      beatTimer = undefined;
      if (ws !== socket || stopped) return;
      try {
        ws.send(JSON.stringify({ type: "ping" }));
      } catch {
        // The close below does the rest.
      }
      silenceTimer = setTimer(() => {
        silenceTimer = undefined;
        if (ws !== socket || stopped) return;
        // Silent for too long: give the socket up and come back, as after any drop.
        ws.onopen = ws.onmessage = ws.onclose = null;
        try {
          ws.close();
        } catch {
          // Already gone.
        }
        lost(ws, 1006);
      }, HEARTBEAT_TIMEOUT_MS);
      beat(ws);
    }, HEARTBEAT_MS);
  }

  function ask() {
    if (syncPending) return;
    syncPending = true;
    sendSync();
    syncTimer = setTimer(() => {
      syncTimer = undefined;
      syncPending = false;
    }, SYNC_TIMEOUT_MS);
  }

  function requestSync() {
    if (status === "connected") ask();
  }

  function markConnected(ws: SocketLike) {
    failures = 0;
    setStatus("connected");
    if (ws === socket) {
      if (heartbeat) {
        stopBeat();
        beat(ws);
      }
      ask();
    }
  }

  /** The socket is over, closed by the server or found dead: come back, or stop for good. */
  function lost(ws: SocketLike, code: number) {
    if (ws !== socket) return;
    socket = undefined;
    clearSync();
    stopBeat();
    if (stopped) return;
    if (code === CLOSE_CODES.forbidden || code === CLOSE_CODES.sessionEnded) {
      setStatus("denied");
      return;
    }
    const delay = reconnectDelay(failures);
    failures += 1;
    setStatus(failures >= OFFLINE_AFTER ? "offline" : "reconnecting");
    retryTimer = setTimer(connect, delay);
  }

  function connect() {
    if (stopped) return;
    retryTimer = undefined;
    clearSync();
    if (failures === 0 && status !== "connected") setStatus("connecting");
    const ws = createSocket(boardSocketUrl(audience, location));
    socket = ws;

    ws.onopen = () => {
      if (ws !== socket) return;
      if (audience === "gm") {
        // The game master says which room to watch; the server answers with the scene.
        if (roomId) {
          ws.send(JSON.stringify({ type: "room.subscribe", roomId }));
        }
      } else {
        // A display has no say: its credential names the room and the scene follows.
        markConnected(ws);
      }
    };

    ws.onmessage = (event) => {
      if (ws !== socket) return;
      heard();
      if (typeof event.data !== "string") return;
      const parsed = parseIncomingMessage(event.data);
      if (!parsed.ok) return;
      const message = parsed.message;
      if (message.type === "room.subscribed") {
        if (message.roomId === roomId) markConnected(ws);
        return;
      }
      if ("roomId" in message && typeof message.roomId === "string") {
        // A display learns its room from the first thing it hears; after that, only that room.
        if (roomId === undefined) roomId = message.roomId;
        else if (message.roomId !== roomId) return;
      }
      if (message.type === "scene.snapshot" || message.type === "board.empty") {
        clearSync();
      }
      // Nothing on the table means no snapshot follows the list: that is the whole answer.
      // Without this, the scene the game master then prepares (the first one, or the one
      // just created) could not be asked for until the timeout.
      if (message.type === "scene.shown" && message.sceneId === null) {
        clearSync();
      }
      onMessage(message);
    };

    ws.onclose = (event) => lost(ws, event.code);
  }

  connect();

  return {
    requestSync,
    send(intent) {
      if (!socket || status !== "connected") return false;
      socket.send(JSON.stringify(intent));
      return true;
    },
    retryNow() {
      if (stopped || status === "connected" || status === "denied") return;
      if (retryTimer === undefined) return;
      clearTimer(retryTimer);
      connect();
    },
    stop() {
      stopped = true;
      if (retryTimer !== undefined) clearTimer(retryTimer);
      clearSync();
      stopBeat();
      const ws = socket;
      socket = undefined;
      ws?.close();
    },
  };
}
