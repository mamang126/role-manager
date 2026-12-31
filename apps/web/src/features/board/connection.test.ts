import { beforeAll, describe, expect, test } from "bun:test";
import type { ProtocolMessage } from "@role-manager/protocol";
import {
  FIRST_DELAY_MS,
  HEARTBEAT_MS,
  HEARTBEAT_TIMEOUT_MS,
  MAX_DELAY_MS,
  SYNC_TIMEOUT_MS,
  boardSocketUrl,
  createBoardConnection,
  reconnectDelay,
  type BoardAudience,
  type BoardConnectionStatus,
  type SocketLike,
} from "./connection";
import { EMPTY_BOARD, applyBoardMessage, type BoardState } from "./boardState";

class FakeSocket implements SocketLike {
  onopen: SocketLike["onopen"] = null;
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  sent: unknown[] = [];
  closed = false;
  constructor(readonly url: string) {}
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.closed = true;
  }
  open() {
    this.onopen?.({});
  }
  receive(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
  drop(code = 1006) {
    this.onclose?.({ code });
  }
}

function setup(
  audience: BoardAudience,
  roomId?: string,
  getSceneId?: () => string | null,
) {
  const sockets: FakeSocket[] = [];
  const timers: { cb: () => void; ms: number; live: boolean }[] = [];
  const statuses: BoardConnectionStatus[] = [];
  const messages: ProtocolMessage[] = [];
  const connection = createBoardConnection({
    audience,
    roomId,
    getSceneId,
    onMessage: (m) => messages.push(m),
    onStatus: (s) => statuses.push(s),
    createSocket: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
    setTimer: (cb, ms) => {
      const timer = { cb, ms, live: true };
      timers.push(timer);
      return timer;
    },
    clearTimer: (handle) => {
      (handle as { live: boolean }).live = false;
    },
  });
  const fire = () => {
    const timer = timers.filter((t) => t.live).at(-1);
    if (timer) {
      timer.live = false;
      timer.cb();
    }
  };
  return { connection, sockets, timers, statuses, messages, fire };
}

beforeAll(() => {
  Object.assign(globalThis, {
    location: { protocol: "http:", host: "localhost:3000" },
  });
});

describe("reconnectDelay", () => {
  test("grows, and has a ceiling", () => {
    expect([0, 1, 2, 3].map(reconnectDelay)).toEqual([500, 1000, 2000, 4000]);
    expect(reconnectDelay(4)).toBe(MAX_DELAY_MS);
    expect(reconnectDelay(40)).toBe(MAX_DELAY_MS);
  });
});

describe("board connection", () => {
  test("the audience picks the socket", () => {
    const loc = { protocol: "https:", host: "mesa.example" };
    expect(boardSocketUrl("gm", loc)).toBe("wss://mesa.example/ws");
    expect(boardSocketUrl("display", loc)).toBe(
      "wss://mesa.example/ws/display",
    );
  });

  test("the game master subscribes, then asks for the scene", () => {
    const { sockets, statuses } = setup("gm", "room-1");
    const socket = sockets[0]!;
    socket.open();
    expect(socket.sent).toEqual([{ type: "room.subscribe", roomId: "room-1" }]);
    socket.receive({ type: "room.subscribed", roomId: "room-1" });
    expect(statuses).toEqual(["connected"]);
    expect(socket.sent.at(-1)).toEqual({
      type: "board.sync",
      roomId: "room-1",
    });
  });

  test("the game master asks for the scene it is preparing, and sends intents only while connected", () => {
    let chosen: string | null = "scene-7";
    const { sockets, connection } = setup("gm", "room-1", () => chosen);
    const socket = sockets[0]!;
    expect(connection.send({ type: "scene.create" })).toBe(false);
    socket.open();
    socket.receive({ type: "room.subscribed", roomId: "room-1" });
    expect(socket.sent.at(-1)).toEqual({
      type: "board.sync",
      roomId: "room-1",
      sceneId: "scene-7",
    });
    chosen = null;
    expect(connection.send({ type: "scene.create", name: "x" })).toBe(true);
    expect(socket.sent.at(-1)).toEqual({ type: "scene.create", name: "x" });
  });

  test("a display sends no subscription and learns its room", () => {
    const { sockets, messages, connection } = setup("display");
    const socket = sockets[0]!;
    socket.open();
    expect(socket.sent).toEqual([]);
    socket.receive({ type: "board.empty", roomId: "room-9" });
    expect(messages).toHaveLength(1);
    // From now on only that room counts.
    socket.receive({ type: "board.empty", roomId: "room-other" });
    expect(messages).toHaveLength(1);
    connection.requestSync();
    expect(socket.sent).toEqual([{ type: "board.sync", roomId: "room-9" }]);
  });

  test("invalid and unknown messages are ignored", () => {
    const { sockets, messages } = setup("display");
    const socket = sockets[0]!;
    socket.open();
    socket.onmessage?.({ data: "not json" });
    socket.onmessage?.({ data: JSON.stringify({ type: "banana" }) });
    socket.onmessage?.({ data: JSON.stringify({ type: "board.empty" }) });
    socket.onmessage?.({ data: new ArrayBuffer(2) });
    expect(messages).toEqual([]);
  });

  test("it reconnects with a growing wait and asks for the scene again", () => {
    const { sockets, statuses, timers, fire } = setup("gm", "room-1");
    sockets[0]!.open();
    sockets[0]!.receive({ type: "room.subscribed", roomId: "room-1" });
    sockets[0]!.drop();
    expect(statuses.at(-1)).toBe("reconnecting");
    expect(timers.at(-1)!.ms).toBe(500);
    fire();
    expect(sockets).toHaveLength(2);
    sockets[1]!.drop();
    expect(timers.at(-1)!.ms).toBe(1000);
    fire();
    sockets[2]!.drop();
    expect(statuses.at(-1)).toBe("offline");
    expect(timers.at(-1)!.ms).toBe(2000);
    fire();
    sockets[3]!.open();
    sockets[3]!.receive({ type: "room.subscribed", roomId: "room-1" });
    expect(statuses.at(-1)).toBe("connected");
    expect(sockets[3]!.sent.at(-1)).toEqual({
      type: "board.sync",
      roomId: "room-1",
    });
    // The wait starts over after a good connection.
    sockets[3]!.drop();
    expect(timers.at(-1)!.ms).toBe(500);
  });

  test("a refusal for good does not retry", () => {
    const { sockets, statuses, timers } = setup("gm", "room-1");
    sockets[0]!.drop(4403);
    expect(statuses.at(-1)).toBe("denied");
    expect(timers.filter((t) => t.live)).toEqual([]);
  });

  test("a sync is asked once until the scene arrives or time runs out", () => {
    const { sockets, connection, timers } = setup("gm", "room-1");
    const socket = sockets[0]!;
    socket.open();
    socket.receive({ type: "room.subscribed", roomId: "room-1" });
    socket.sent.length = 0;
    connection.requestSync();
    connection.requestSync();
    expect(socket.sent).toHaveLength(0); // the one from joining is still pending
    socket.receive({ type: "board.empty", roomId: "room-1" });
    connection.requestSync();
    connection.requestSync();
    expect(socket.sent).toHaveLength(1);
    const timer = timers.filter((t) => t.live).at(-1)!;
    expect(timer.ms).toBe(SYNC_TIMEOUT_MS);
    timer.cb();
    connection.requestSync();
    expect(socket.sent).toHaveLength(2);
  });

  test("stopping closes the socket and cancels the retry", () => {
    const { sockets, connection, timers } = setup("gm", "room-1");
    sockets[0]!.drop();
    connection.stop();
    expect(timers.filter((t) => t.live)).toEqual([]);
    const live = setup("gm", "room-1");
    live.connection.stop();
    expect(live.sockets[0]!.closed).toBe(true);
  });

  test("with nothing on the table the first ask is answered by the list alone, so the scene to prepare can be asked for", () => {
    const { connection, sockets } = setup("gm", "room-1");
    const socket = sockets[0]!;
    socket.open();
    socket.receive({ type: "room.subscribed", roomId: "room-1" });
    const asked = () =>
      socket.sent.filter((m) => (m as { type: string }).type === "board.sync")
        .length;
    expect(asked()).toBe(1);
    // The server answers a table with nothing on it with the list and no snapshot.
    socket.receive({ type: "scene.list", roomId: "room-1", scenes: [] });
    connection.requestSync();
    expect(asked()).toBe(1);
    socket.receive({ type: "scene.shown", roomId: "room-1", sceneId: null });
    connection.requestSync();
    expect(asked()).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// A screen on the table (F4-12): it must come back on its own.
// ---------------------------------------------------------------------------

/** Timers that run when the test moves the clock, so a minute takes no time. */
function clockedScreen() {
  let now = 0;
  const pending: { at: number; cb: () => void; live: boolean }[] = [];
  const sockets: FakeSocket[] = [];
  const statuses: BoardConnectionStatus[] = [];
  let board: BoardState = EMPTY_BOARD;
  let online = true;
  const connection = createBoardConnection({
    audience: "display",
    onMessage: (message) => {
      board = applyBoardMessage(board, message).state;
    },
    onStatus: (s) => statuses.push(s),
    createSocket: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      // While the network is down the browser fails at once, so the socket just closes.
      if (!online) queueMicrotask(() => socket.drop(1006));
      return socket;
    },
    setTimer: (cb, ms) => {
      const timer = { at: now + ms, cb, live: true };
      pending.push(timer);
      return timer;
    },
    clearTimer: (handle) => {
      (handle as { live: boolean }).live = false;
    },
  });
  /** Moves the clock, running timers (and the closes they cause) in order. */
  async function advance(ms: number) {
    const end = now + ms;
    for (;;) {
      await Promise.resolve();
      const due = pending
        .filter((t) => t.live && t.at <= end)
        .sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      due.live = false;
      now = due.at;
      due.cb();
    }
    now = end;
    await Promise.resolve();
  }
  return {
    connection,
    sockets,
    statuses,
    advance,
    board: () => board,
    setOnline(value: boolean) {
      online = value;
    },
    last: () => sockets.at(-1)!,
    sentOfType: (socket: FakeSocket, type: string) =>
      socket.sent.filter((m) => (m as { type: string }).type === type),
  };
}

const publicSnapshot = (sceneId: string, seq = 0) => ({
  type: "scene.snapshot",
  roomId: "room-1",
  sceneId,
  seq,
  scene: {
    mapAssetId: null,
    viewRect: { x: 10, y: 10, width: 100, height: 80 },
    gridSize: 70,
    gridOffsetX: 0,
    gridOffsetY: 0,
    gridVisible: true,
    tokens: [],
    drawings: [],
  },
});

describe("a screen after a network cut", () => {
  test("a cut of a minute: it keeps trying, then asks for the scene again and shows the board", async () => {
    const screen = clockedScreen();
    const first = screen.last();
    first.open();
    first.receive(publicSnapshot("scene-1", 7));
    expect(screen.board().scene?.sceneId).toBe("scene-1");
    expect(screen.statuses.at(-1)).toBe("connected");

    // The network goes away for a minute: every attempt fails at once.
    screen.setOnline(false);
    first.drop(1006);
    expect(screen.statuses.at(-1)).toBe("reconnecting");
    await screen.advance(60_000);
    // Waits of 0.5, 1, 2, 4, 8 s and then 8 s again: 10 or 11 tries in a minute, none lost.
    expect(screen.sockets.length).toBeGreaterThanOrEqual(8);
    expect(screen.sockets.length).toBeLessThanOrEqual(12);
    expect(screen.statuses.at(-1)).toBe("offline");
    // What was on the screen stays there while it waits.
    expect(screen.board().scene?.sceneId).toBe("scene-1");

    // The network is back: the next try works and the scene is asked for again.
    screen.setOnline(true);
    await screen.advance(8_000);
    const back = screen.last();
    back.open();
    expect(screen.statuses.at(-1)).toBe("connected");
    expect(screen.sentOfType(back, "board.sync").length).toBeGreaterThanOrEqual(
      1,
    );
    // The server answers with the scene (its numbering may have started again).
    back.receive(publicSnapshot("scene-2", 0));
    expect(screen.board().scene).toMatchObject({ sceneId: "scene-2", seq: 0 });
    // A change after that is applied.
    back.receive({
      type: "scene.updated",
      roomId: "room-1",
      sceneId: "scene-2",
      seq: 1,
      scene: {
        mapAssetId: null,
        viewRect: null,
        gridSize: 70,
        gridOffsetX: 0,
        gridOffsetY: 0,
        gridVisible: true,
      },
    });
    expect(screen.board().scene?.viewRect).toBeNull();
    screen.connection.stop();
  });

  test("a server that restarts: the screen waits, comes back and gets the scene that was on the table", async () => {
    const screen = clockedScreen();
    screen.last().open();
    screen.last().receive(publicSnapshot("scene-1", 40));
    screen.setOnline(false);
    screen.sockets[0]!.drop(1006);
    await screen.advance(5_000);
    screen.setOnline(true);
    await screen.advance(8_000);
    const back = screen.last();
    back.open();
    // Counters restart at zero after a restart: the snapshot replaces what was held.
    back.receive(publicSnapshot("scene-1", 0));
    expect(screen.board().scene).toMatchObject({ sceneId: "scene-1", seq: 0 });
    screen.connection.stop();
  });

  test("a connection that goes silent without closing is dropped and replaced", async () => {
    const screen = clockedScreen();
    const first = screen.last();
    first.open();
    first.receive(publicSnapshot("scene-1"));
    await screen.advance(HEARTBEAT_MS);
    expect(screen.sentOfType(first, "ping")).toHaveLength(1);
    // Nothing comes back, no close either: after the timeout it is given up.
    await screen.advance(HEARTBEAT_TIMEOUT_MS);
    expect(first.closed).toBe(true);
    expect(screen.statuses.at(-1)).toBe("reconnecting");
    await screen.advance(FIRST_DELAY_MS);
    expect(screen.sockets).toHaveLength(2);
    screen.last().open();
    expect(screen.statuses.at(-1)).toBe("connected");
    screen.connection.stop();
  });

  test("a connection that answers is kept, however long it lasts", async () => {
    const screen = clockedScreen();
    const first = screen.last();
    first.open();
    first.receive(publicSnapshot("scene-1"));
    for (let i = 0; i < 20; i++) {
      await screen.advance(HEARTBEAT_MS);
      first.receive({ type: "pong" });
    }
    expect(screen.sockets).toHaveLength(1);
    expect(first.closed).toBe(false);
    expect(screen.statuses.at(-1)).toBe("connected");
    screen.connection.stop();
  });

  test("a game master's connection pings too: the server closes a silent socket (F4-13)", async () => {
    const { sockets, timers, connection } = setup("gm", "room-1");
    sockets[0]!.open();
    sockets[0]!.receive({ type: "room.subscribed", roomId: "room-1" });
    expect(timers.some((t) => t.ms === HEARTBEAT_MS && t.live)).toBe(true);
    connection.stop();
  });
});
