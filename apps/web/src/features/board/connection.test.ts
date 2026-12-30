import { beforeAll, describe, expect, test } from "bun:test";
import type { ProtocolMessage } from "@role-manager/protocol";
import {
  MAX_DELAY_MS,
  SYNC_TIMEOUT_MS,
  boardSocketUrl,
  createBoardConnection,
  reconnectDelay,
  type BoardAudience,
  type BoardConnectionStatus,
  type SocketLike,
} from "./connection";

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
