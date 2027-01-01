import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { websocket } from "@hono/bun";
import { gmScene, publicScene, type BoardScene } from "@role-manager/core";
import {
  hashToken,
  randomToken,
  sceneViewRect,
  type DisplayRecord,
} from "@role-manager/db";
import {
  CLOSE_CODES,
  GmBoardEventSchema,
  MAX_DROPPED_PER_SECOND,
  MAX_MESSAGE_BYTES,
  MAX_MESSAGES_PER_SECOND,
  PresenceChangedMessageSchema,
  PublicBoardEventSchema,
} from "@role-manager/protocol";
import { DISPLAY_COOKIE } from "./app";
import { readDungeon } from "./dungeon-record";
import { readPlaces } from "./places-record";
import {
  createConnectionRegistry,
  type ConnectionRegistry,
} from "./connections";
import { setRegistrationMode } from "./instance-settings";
import { SESSION_RECHECK_MS } from "./session-watch";
import { DRAG_INTERVAL_MS } from "./socket-limits";
import { ORIGIN, createTestApp, type TestApp } from "./test-helpers";

/*
 * The live board (F4-4) over real sockets: a server on a free port, clients that record
 * every frame. A fake clock drives the socket limits and session checks; each `send`
 * moves it 40 ms, under the message limit, unless the test says otherwise.
 */

type Message = { type: string } & Record<string, unknown>;

interface Client {
  raw: string[];
  messages: Message[];
  closeCode: Promise<number>;
  isOpen(): boolean;
  /** Pongs received so far. */
  pongs(): number;
  send(message: unknown, tick?: number): void;
  sendRaw(data: string | Uint8Array, tick?: number): void;
  /** Waits for the first message that matches and was not returned before; returns it. */
  next(match: (m: Message) => boolean, what?: string): Promise<Message>;
  /** Every frame the server sent before this point has arrived. */
  barrier(): Promise<void>;
  /** Messages since the mark. */
  since(mark: number): Message[];
  close(): void;
}

let t: TestApp;
let server: ReturnType<typeof Bun.serve>;
let now: number;
let registry: ConnectionRegistry;
let gm: { cookie: string; id?: string };
let ana: { cookie: string; id?: string };
let eve: { cookie: string; id?: string };
let roomId: string;
let sceneId: string;
const open: Client[] = [];

beforeEach(async () => {
  now = Date.now();
  registry = createConnectionRegistry();
  t = createTestApp(undefined, { clock: () => now, connections: registry });
  server = Bun.serve({ port: 0, fetch: t.app.fetch, websocket });
  gm = await t.register("gm@example.com");
  await setRegistrationMode(t.handle.settings, "open");
  ana = await t.register("ana@example.com");
  eve = await t.register("eve@example.com");
  const room = await t.call(gm.cookie, "POST", "/api/rooms", {
    name: "Mesa",
    systemId: "dnd5e",
  });
  roomId = ((await room.json()) as { id: string }).id;
  await t.handle.rooms.addMember(roomId, ana.id!, "player");
  const scene = await t.handle.scenes.create(roomId, { name: "Cripta" });
  sceneId = scene.id;
  await t.handle.scenes.show(roomId, sceneId);
});

afterEach(async () => {
  for (const client of open.splice(0)) client.close();
  await server.stop(true);
  await t.close();
});

async function connect(
  path: string,
  headers: Record<string, string>,
): Promise<Client> {
  const ws = new WebSocket(`ws://localhost:${server.port}${path}`, {
    headers: { origin: ORIGIN, ...headers },
  } as never);
  const raw: string[] = [];
  const messages: Message[] = [];
  /** Messages already returned by `next`. */
  const taken = new Set<number>();
  let pongs = 0;
  let isOpen = false;
  const closeCode = new Promise<number>((resolve) => {
    ws.onclose = (e) => {
      isOpen = false;
      resolve(e.code);
    };
  });
  ws.onmessage = (e) => {
    const text = String(e.data);
    const message = JSON.parse(text) as Message;
    if (message.type === "pong") {
      pongs += 1;
      return;
    }
    raw.push(text);
    messages.push(message);
  };
  await new Promise<void>((resolve, reject) => {
    ws.onopen = () => {
      isOpen = true;
      resolve();
    };
    ws.onerror = () => reject(new Error("connection failed"));
  });
  const until = async (ok: () => boolean, what: string) => {
    for (let i = 0; i < 400; i++) {
      if (ok()) return;
      await Bun.sleep(5);
    }
    throw new Error(`timed out waiting for ${what}`);
  };
  const client: Client = {
    raw,
    messages,
    closeCode,
    isOpen: () => isOpen,
    pongs: () => pongs,
    send(message, tick = 40) {
      client.sendRaw(JSON.stringify(message), tick);
    },
    sendRaw(data, tick = 40) {
      now += tick;
      ws.send(data);
    },
    async next(match, what = "a message") {
      let found: Message | undefined;
      await until(() => {
        const index = messages.findIndex((m, i) => !taken.has(i) && match(m));
        if (index < 0) return false;
        found = messages[index];
        taken.add(index);
        return true;
      }, what);
      return found!;
    },
    async barrier() {
      const expected = pongs + 1;
      client.send({ type: "ping" });
      await until(() => pongs >= expected, "pong");
    },
    since: (mark) => messages.slice(mark),
    close: () => ws.close(),
  };
  open.push(client);
  return client;
}

/** A member's game socket, watching the room, after its first board state. */
async function member(cookie: string): Promise<Client> {
  const client = await connect("/ws", { cookie });
  client.send({ type: "room.subscribe", roomId });
  await client.next((m) => m.type === "room.subscribed", "room.subscribed");
  await client.next(
    (m) => m.type === "scene.snapshot" || m.type === "board.empty",
    "the board",
  );
  return client;
}

async function pairDisplay(): Promise<{
  display: DisplayRecord;
  credential: string;
}> {
  // Test-only: F4-11 will issue credentials; here one is made by hand.
  const credential = randomToken();
  const display = await t.handle.displays.create({
    roomId,
    label: "TV",
    credentialHash: hashToken(credential),
  });
  return { display, credential };
}

async function screen(credential: string): Promise<Client> {
  const client = await connect("/ws/display", {
    cookie: `${DISPLAY_COOKIE}=${credential}`,
  });
  await client.next(
    (m) => m.type === "scene.snapshot" || m.type === "board.empty",
    "the board",
  );
  return client;
}

let requests = 0;
const revision = async (id = sceneId) =>
  (await t.handle.scenes.get(id))!.revision;

/** Sends a change as the game master and waits for the answer to it. */
async function change(
  client: Client,
  intent: Record<string, unknown>,
): Promise<Message> {
  const requestId = `req-${++requests}`;
  client.send({
    roomId,
    sceneId,
    expectedRevision: await revision(),
    ...intent,
    requestId,
  });
  return client.next(
    (m) =>
      (m.type === "board.accepted" || m.type === "board.rejected") &&
      m.requestId === requestId,
    `the answer to ${String(intent.type)}`,
  );
}

const visible = {
  type: "token.add",
  x: 1,
  y: 2,
  width: 1,
  height: 1,
  name: "Goblin",
  color: "#0f0",
};
const hidden = { ...visible, name: "Secret Dragon", hidden: true };

async function stored(id = sceneId): Promise<BoardScene> {
  const record = (await t.handle.scenes.get(id))!;
  return {
    ...record,
    dungeon: readDungeon(record),
    places: readPlaces(record),
    viewRect: sceneViewRect(record),
    tokens: await t.handle.scenes.listTokens(id),
    drawings: await t.handle.scenes.listDrawings(id),
  };
}

const tokenIds = async () =>
  (await t.handle.scenes.listTokens(sceneId)).map((token) => token.id);

describe("three actors", () => {
  test("the game master gets everything, a player only what is public and cannot write, an outsider nothing", async () => {
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    const outsider = await connect("/ws", { cookie: eve.cookie });
    outsider.send({ type: "room.subscribe", roomId });

    const answer = await change(master, visible);
    expect(answer.type).toBe("board.accepted");
    const gmEvent = await master.next((m) => m.type === "token.created");
    expect(GmBoardEventSchema.safeParse(gmEvent).success).toBe(true);
    expect(gmEvent.token).toMatchObject({ name: "Goblin", hidden: false });
    const playerEvent = await player.next((m) => m.type === "token.created");
    expect(PublicBoardEventSchema.safeParse(playerEvent).success).toBe(true);
    expect(playerEvent.token).not.toHaveProperty("hidden");

    // The player tries to write: nothing saved, no answer, nobody hears of it.
    const before = await tokenIds();
    const playerMark = player.messages.length;
    const gmMark = master.messages.length;
    player.send({
      ...visible,
      roomId,
      sceneId,
      requestId: "from-player",
      expectedRevision: await revision(),
    });
    player.send({
      type: "token.move",
      roomId,
      sceneId,
      requestId: "from-player-2",
      expectedRevision: await revision(),
      tokenId: before[0],
      x: 50,
      y: 50,
    });
    player.send({ type: "scene.show", roomId, sceneId: null, requestId: "p3" });
    player.send({
      type: "token.drag",
      roomId,
      sceneId,
      tokenId: before[0],
      x: 9,
      y: 9,
    });
    await player.barrier();
    await master.barrier();
    expect(await tokenIds()).toEqual(before);
    expect((await t.handle.scenes.listTokens(sceneId))[0]).toMatchObject({
      x: 1,
      y: 2,
    });
    expect((await t.handle.scenes.getShown(roomId))?.id).toBe(sceneId);
    expect(player.since(playerMark)).toEqual([]);
    expect(master.since(gmMark)).toEqual([]);

    // The outsider never got a subscription, a snapshot or an event; writing does nothing.
    outsider.send({
      ...visible,
      roomId,
      sceneId,
      requestId: "from-outsider",
      expectedRevision: await revision(),
    });
    await outsider.barrier();
    expect(outsider.messages).toEqual([]);
    expect(await tokenIds()).toEqual(before);
  });

  test("a game master of another room cannot touch this room's scene, and learns nothing of it", async () => {
    const other = await t.call(eve.cookie, "POST", "/api/rooms", {
      name: "Otra",
      systemId: "dnd5e",
    });
    const otherRoom = ((await other.json()) as { id: string }).id;
    const intruder = await connect("/ws", { cookie: eve.cookie });
    intruder.send({ type: "room.subscribe", roomId: otherRoom });
    await intruder.next((m) => m.type === "room.subscribed");
    const missing = { roomId: otherRoom, requestId: "x1", expectedRevision: 1 };
    intruder.send({ ...visible, ...missing, sceneId });
    intruder.send({
      ...visible,
      ...missing,
      requestId: "x2",
      sceneId: "no-such-scene",
    });
    const first = await intruder.next((m) => m.type === "board.rejected");
    const second = await intruder.next((m) => m.type === "board.rejected");
    // A scene of another room looks exactly like one that does not exist.
    expect({ ...first, requestId: "", sceneId: "" }).toEqual({
      ...second,
      requestId: "",
      sceneId: "",
    });
    expect(first.reason).toBe("not_found");
    expect(await tokenIds()).toEqual([]);
  });
});

describe("hidden tokens", () => {
  test("players and displays get nothing of a hidden token, in snapshots or moves; the game master does", async () => {
    const { credential } = await pairDisplay();
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    const tv = await screen(credential);

    await change(master, hidden);
    const created = await master.next((m) => m.type === "token.created");
    const secret = (created.token as { id: string }).id;
    expect(created.token).toMatchObject({
      name: "Secret Dragon",
      hidden: true,
    });

    await change(master, { type: "token.move", tokenId: secret, x: 7, y: 7 });
    await master.next((m) => m.type === "token.updated");
    master.send({
      type: "token.drag",
      roomId,
      sceneId,
      tokenId: secret,
      x: 8,
      y: 8,
    });
    await change(master, {
      type: "token.update",
      tokenId: secret,
      name: "Still Secret",
    });
    await change(master, visible);
    await master.barrier();

    // New connections: their snapshots leave it out too.
    const latePlayer = await member(ana.cookie);
    const lateTv = await screen(credential);
    player.send({ type: "board.sync", roomId });
    await player.next((m) => m.type === "scene.snapshot" && m.seq !== 0);
    await player.barrier();
    await tv.barrier();

    for (const client of [player, tv, latePlayer, lateTv]) {
      const all = client.raw.join("\n");
      expect(all).not.toContain(secret);
      expect(all).not.toContain("Secret");
      expect(all).toContain("Goblin");
      for (const message of client.messages) {
        expect(message.type).not.toBe("token.dragged");
        if (message.type === "presence.changed") {
          // F4-13: room news, not board. It must still hold nothing but the contract, and
          // no `displays` field for a player.
          expect(PresenceChangedMessageSchema.safeParse(message).success).toBe(
            true,
          );
          expect("displays" in message).toBe(false);
        } else if (
          message.type !== "board.empty" &&
          message.type !== "room.subscribed"
        ) {
          expect(PublicBoardEventSchema.safeParse(message).success).toBe(true);
        }
      }
    }
    // The visible token is the only change they saw: no gap that would betray the rest.
    expect(
      player.messages.filter((m) => m.type === "token.created"),
    ).toHaveLength(1);
    expect(player.messages.find((m) => m.type === "token.created")?.seq).toBe(
      1,
    );
    expect(master.raw.join("\n")).toContain("Still Secret");
  });

  test("revealing a hidden token reaches players as created, whole, not as updated", async () => {
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    await change(master, hidden);
    const created = await master.next((m) => m.type === "token.created");
    const id = (created.token as { id: string }).id;
    const mark = player.messages.length;
    await change(master, { type: "token.update", tokenId: id, hidden: false });
    await player.barrier();
    const seen = player.since(mark);
    expect(seen.map((m) => m.type)).toEqual(["token.created"]);
    expect(seen[0]!.token).toEqual({
      id,
      x: 1,
      y: 2,
      width: 1,
      height: 1,
      name: "Secret Dragon",
      color: "#0f0",
      assetId: null,
    });
    // The game master, who always saw it, gets an update.
    expect(
      (await master.next((m) => m.type === "token.updated")).token,
    ).toMatchObject({
      id,
      hidden: false,
    });
  });
});

describe("showing scenes", () => {
  test("showing a scene sends its snapshot to the table; an unshown scene sends nothing", async () => {
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    const backstage = await t.handle.scenes.create(roomId, { name: "Bosque" });
    const mark = player.messages.length;
    // Editing a scene that is not shown sends nothing to the table.
    master.send({
      ...visible,
      roomId,
      sceneId: backstage.id,
      requestId: "bs-1",
      expectedRevision: 1,
    });
    await master.next(
      (m) => m.type === "board.accepted" && m.requestId === "bs-1",
    );
    await player.barrier();
    expect(player.since(mark)).toEqual([]);

    master.send({
      type: "scene.show",
      roomId,
      sceneId: backstage.id,
      requestId: "s1",
    });
    const snapshot = await player.next(
      (m) => m.type === "scene.snapshot" && m.sceneId === backstage.id,
    );
    expect((snapshot.scene as { tokens: unknown[] }).tokens).toHaveLength(1);
    expect(snapshot.scene).not.toHaveProperty("name");
    await master.next(
      (m) => m.type === "scene.shown" && m.sceneId === backstage.id,
      "scene.shown for the new scene",
    );

    master.send({ type: "scene.show", roomId, sceneId: null, requestId: "s2" });
    await player.next((m) => m.type === "board.empty");
  });
});

describe("the list of scenes", () => {
  const answer = (client: Client, requestId: string) =>
    client.next(
      (m) =>
        (m.type === "board.accepted" || m.type === "board.rejected") &&
        m.requestId === requestId,
      `the answer to ${requestId}`,
    );
  const names = async () =>
    (await t.handle.scenes.listByRoom(roomId)).map((s) => s.name);

  test("the game master gets the list when joining and on every board.sync", async () => {
    await t.handle.scenes.create(roomId, { name: "Bosque" });
    const master = await connect("/ws", { cookie: gm.cookie });
    master.send({ type: "room.subscribe", roomId });
    const list = await master.next((m) => m.type === "scene.list");
    expect((list.scenes as { name: string }[]).map((s) => s.name)).toEqual([
      "Cripta",
      "Bosque",
    ]);
    expect((await t.handle.scenes.listByRoom(roomId)).map((s) => s.id)).toEqual(
      (list.scenes as { id: string }[]).map((s) => s.id),
    );
    master.send({ type: "board.sync", roomId });
    await master.next((m) => m.type === "scene.list", "the list again");
  });

  test("create, duplicate, reorder and remove, heard by every game master and by nobody else", async () => {
    const master = await member(gm.cookie);
    const second = await member(gm.cookie);
    const player = await member(ana.cookie);
    const { credential } = await pairDisplay();
    const tv = await screen(credential);
    const marks = [player.messages.length, tv.messages.length];

    master.send({
      type: "scene.create",
      roomId,
      requestId: "c1",
      name: "Taberna",
    });
    const accepted = await answer(master, "c1");
    expect(accepted.type).toBe("board.accepted");
    const created = await master.next(
      (m) => m.type === "scene.created" && m.sceneId === accepted.sceneId,
    );
    expect(GmBoardEventSchema.safeParse(created).success).toBe(true);
    expect(created.scene).toMatchObject({ name: "Taberna", revision: 1 });
    await second.next((m) => m.type === "scene.created");
    const tavern = accepted.sceneId as string;
    expect((await t.handle.scenes.get(tavern))?.shown).toBe(false);

    // Duplicate the shown scene, with a token in it.
    await change(master, visible);
    master.send({
      type: "scene.duplicate",
      roomId,
      sceneId,
      requestId: "d1",
      expectedRevision: await revision(),
      name: "Cripta (copia)",
    });
    const copy = await answer(master, "d1");
    expect(copy.type).toBe("board.accepted");
    const copyId = copy.sceneId as string;
    expect(copyId).not.toBe(sceneId);
    expect(await t.handle.scenes.listTokens(copyId)).toHaveLength(1);
    expect((await t.handle.scenes.get(copyId))?.shown).toBe(false);
    expect((await t.handle.scenes.getShown(roomId))?.id).toBe(sceneId);

    // Reorder: the copy goes first.
    master.send({
      type: "scene.reorder",
      roomId,
      requestId: "o1",
      sceneIds: [copyId, tavern, sceneId],
    });
    const reordered = await master.next((m) => m.type === "scene.reordered");
    expect(reordered.sceneIds).toEqual([copyId, tavern, sceneId]);
    await second.next((m) => m.type === "scene.reordered");
    expect(await names()).toEqual(["Cripta (copia)", "Taberna", "Cripta"]);

    // Remove the tavern.
    master.send({
      type: "scene.remove",
      roomId,
      sceneId: tavern,
      requestId: "r1",
      expectedRevision: await revision(tavern),
    });
    await master.next(
      (m) => m.type === "scene.removed" && m.sceneId === tavern,
    );
    await second.next((m) => m.type === "scene.removed");
    expect(await t.handle.scenes.get(tavern)).toBeUndefined();

    // Nothing of any of it reached the table. The only message was our own token.
    await player.barrier();
    await tv.barrier();
    for (const [client, mark] of [
      [player, marks[0]!],
      [tv, marks[1]!],
    ] as const) {
      const heard = client.since(mark);
      expect(heard.map((m) => m.type)).toEqual(["token.created"]);
      const text = client.raw.slice(mark).join("");
      for (const secret of [tavern, copyId, "Taberna", "copia"]) {
        expect(text).not.toContain(secret);
      }
    }
  });

  test("editing a scene that is not shown sends nothing to players or displays", async () => {
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    const { credential } = await pairDisplay();
    const tv = await screen(credential);
    const backstage = await t.handle.scenes.create(roomId, { name: "Sótano" });
    const marks = [player.messages.length, tv.messages.length];
    for (const [i, intent] of [
      { ...visible, name: "Rata" },
      hidden,
      { type: "scene.update", gridSize: 5 },
    ].entries()) {
      master.send({
        ...intent,
        roomId,
        sceneId: backstage.id,
        requestId: `bk-${i}`,
        expectedRevision: await revision(backstage.id),
      });
      expect((await answer(master, `bk-${i}`)).type).toBe("board.accepted");
    }
    await player.barrier();
    await tv.barrier();
    expect(player.since(marks[0]!)).toEqual([]);
    expect(tv.since(marks[1]!)).toEqual([]);
    for (const client of [player, tv]) {
      const text = client.raw.join("");
      expect(text).not.toContain(backstage.id);
      expect(text).not.toContain("Sótano");
    }
  });

  test("deleting the scene on the table leaves players and displays on an empty board", async () => {
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    const { credential } = await pairDisplay();
    const tv = await screen(credential);
    const marks = [player.messages.length, tv.messages.length];
    master.send({
      type: "scene.remove",
      roomId,
      sceneId,
      requestId: "rm-shown",
      expectedRevision: await revision(),
    });
    await player.next((m) => m.type === "board.empty");
    await tv.next((m) => m.type === "board.empty");
    await master.next(
      (m) => m.type === "scene.removed" && m.sceneId === sceneId,
    );
    await master.next((m) => m.type === "scene.shown" && m.sceneId === null);
    expect(await t.handle.scenes.getShown(roomId)).toBeUndefined();
    expect(player.since(marks[0]!).map((m) => m.type)).toEqual(["board.empty"]);
    expect(tv.since(marks[1]!).map((m) => m.type)).toEqual(["board.empty"]);
    // A reconnecting player is also told: nothing on the table.
    const again = await connect("/ws", { cookie: ana.cookie });
    again.send({ type: "room.subscribe", roomId });
    await again.next((m) => m.type === "board.empty");
  });

  test("deleting a scene that is not shown tells the table nothing", async () => {
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    const spare = await t.handle.scenes.create(roomId, { name: "Sobra" });
    const mark = player.messages.length;
    master.send({
      type: "scene.remove",
      roomId,
      sceneId: spare.id,
      requestId: "rm-spare",
      expectedRevision: 1,
    });
    await master.next((m) => m.type === "scene.removed");
    await player.barrier();
    expect(player.since(mark)).toEqual([]);
    expect((await t.handle.scenes.getShown(roomId))?.id).toBe(sceneId);
  });

  test("a stale revision, a foreign scene and a wrong order are refused to the sender only", async () => {
    const master = await member(gm.cookie);
    const other = await t.call(eve.cookie, "POST", "/api/rooms", {
      name: "Otra",
      systemId: "dnd5e",
    });
    const otherRoom = ((await other.json()) as { id: string }).id;
    const foreign = await t.handle.scenes.create(otherRoom, { name: "Ajena" });
    const second = await member(gm.cookie);
    const mark = second.messages.length;
    master.send({
      type: "scene.remove",
      roomId,
      sceneId,
      requestId: "stale",
      expectedRevision: 99,
    });
    expect((await answer(master, "stale")).reason).toBe("conflict");
    master.send({
      type: "scene.duplicate",
      roomId,
      sceneId: foreign.id,
      requestId: "alien",
      expectedRevision: 1,
    });
    expect((await answer(master, "alien")).reason).toBe("not_found");
    master.send({
      type: "scene.remove",
      roomId,
      sceneId: foreign.id,
      requestId: "alien2",
      expectedRevision: 1,
    });
    expect((await answer(master, "alien2")).reason).toBe("not_found");
    master.send({
      type: "scene.reorder",
      roomId,
      requestId: "bad-order",
      sceneIds: [foreign.id],
    });
    expect((await answer(master, "bad-order")).reason).toBe("conflict");
    await second.barrier();
    expect(second.since(mark)).toEqual([]);
    expect(await t.handle.scenes.get(foreign.id)).toBeDefined();
    expect(await t.handle.scenes.get(sceneId)).toBeDefined();
  });

  test("a scene can be created with its map, only with an image of the room", async () => {
    const master = await member(gm.cookie);
    const map = await t.handle.assets.create({
      roomId,
      mimeType: "image/png",
      width: 2400,
      height: 1650,
      sizeBytes: 10,
      path: "assets/generated.png",
      uploadedBy: gm.id!,
    });
    master.send({
      type: "scene.create",
      roomId,
      requestId: "with-map",
      name: "Reino",
      mapAssetId: map.id,
      gridSize: 75,
      gridVisible: false,
    });
    const created = await answer(master, "with-map");
    expect(created.type).toBe("board.accepted");
    expect(await t.handle.scenes.get(created.sceneId as string)).toMatchObject({
      mapAssetId: map.id,
      gridSize: 75,
      gridVisible: false,
      shown: false,
    });

    // Showing and hiding the grid is a change of the scene like any other.
    const sceneId = created.sceneId as string;
    master.send({
      type: "scene.update",
      roomId,
      sceneId,
      requestId: "show-grid",
      expectedRevision: (await t.handle.scenes.get(sceneId))!.revision,
      gridVisible: true,
    });
    expect((await answer(master, "show-grid")).type).toBe("board.accepted");
    expect((await t.handle.scenes.get(sceneId))!.gridVisible).toBe(true);

    const before = (await t.handle.scenes.listByRoom(roomId)).length;
    master.send({
      type: "scene.create",
      roomId,
      requestId: "no-such-map",
      name: "Reino",
      mapAssetId: "missing",
    });
    expect(await answer(master, "no-such-map")).toMatchObject({
      type: "board.rejected",
      reason: "invalid_asset",
    });
    expect(await t.handle.scenes.listByRoom(roomId)).toHaveLength(before);
  });

  test("a room holds at most 50 scenes, creating or duplicating", async () => {
    const master = await member(gm.cookie);
    const { MAX_SCENES_PER_ROOM } = await import("@role-manager/db");
    for (let i = 1; i < MAX_SCENES_PER_ROOM; i++) {
      await t.handle.scenes.create(roomId, { name: `S${i}` });
    }
    master.send({
      type: "scene.create",
      roomId,
      requestId: "full",
      name: "Una más",
    });
    const refused = await answer(master, "full");
    expect(refused).toMatchObject({ type: "board.rejected", reason: "limit" });
    master.send({
      type: "scene.duplicate",
      roomId,
      sceneId,
      requestId: "full2",
      expectedRevision: await revision(),
    });
    expect((await answer(master, "full2")).reason).toBe("limit");
    expect(await t.handle.scenes.listByRoom(roomId)).toHaveLength(
      MAX_SCENES_PER_ROOM,
    );
  });

  test("players, displays and outsiders cannot create, duplicate, reorder or remove, and get no answer", async () => {
    const player = await member(ana.cookie);
    const master = await member(gm.cookie);
    const { credential } = await pairDisplay();
    const tv = await screen(credential);
    const outsider = await connect("/ws", { cookie: eve.cookie });
    outsider.send({ type: "room.subscribe", roomId });
    const before = (await t.handle.scenes.listByRoom(roomId)).map((s) => s.id);
    const intents = [
      { type: "scene.create", name: "Intrusa" },
      {
        type: "scene.duplicate",
        sceneId,
        expectedRevision: await revision(),
      },
      { type: "scene.reorder", sceneIds: before },
      { type: "scene.remove", sceneId, expectedRevision: await revision() },
    ];
    const marks = [player.messages.length, tv.messages.length];
    for (const [i, intent] of intents.entries()) {
      for (const client of [player, tv, outsider]) {
        client.send({ ...intent, roomId, requestId: `no-${i}` });
      }
    }
    await player.barrier();
    await tv.barrier();
    await outsider.barrier();
    await master.barrier();
    expect(player.since(marks[0]!)).toEqual([]);
    expect(tv.since(marks[1]!)).toEqual([]);
    expect(outsider.messages).toEqual([]);
    expect(master.messages.some((m) => m.type === "scene.created")).toBe(false);
    expect((await t.handle.scenes.listByRoom(roomId)).map((s) => s.id)).toEqual(
      before,
    );
  });
});

describe("map and grid", () => {
  const answer = (client: Client, requestId: string) =>
    client.next(
      (m) =>
        (m.type === "board.accepted" || m.type === "board.rejected") &&
        m.requestId === requestId,
      `the answer to ${requestId}`,
    );

  /** A registered image of a room; the file is not needed here, only the row. */
  async function image(forRoom: string, uploadedBy: string) {
    return t.handle.assets.create({
      roomId: forRoom,
      mimeType: "image/png",
      width: 800,
      height: 600,
      sizeBytes: 10,
      path: `assets/${crypto.randomUUID()}.png`,
      uploadedBy,
    });
  }

  test("a map from another room is refused to the sender only; one of the room is saved, and removing it works", async () => {
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    const { credential } = await pairDisplay();
    const tv = await screen(credential);
    const other = await t.call(eve.cookie, "POST", "/api/rooms", {
      name: "Otra",
      systemId: "dnd5e",
    });
    const otherRoom = ((await other.json()) as { id: string }).id;
    const foreign = await image(otherRoom, eve.id!);
    const own = await image(roomId, gm.id!);
    const marks = [player.messages.length, tv.messages.length];

    // 1. Another room's image: refused, nothing saved, nobody else told.
    const refused = await change(master, {
      type: "scene.update",
      mapAssetId: foreign.id,
    });
    expect(refused.type).toBe("board.rejected");
    expect(refused.reason).toBe("invalid_asset");
    expect((await t.handle.scenes.get(sceneId))!.mapAssetId).toBeNull();
    await player.barrier();
    await tv.barrier();
    expect(player.since(marks[0]!)).toEqual([]);
    expect(tv.since(marks[1]!)).toEqual([]);

    // 2. The room's own image, with a new grid: saved, and the table (the scene is shown)
    //    gets the public map and grid, with no name or revision.
    const accepted = await change(master, {
      type: "scene.update",
      mapAssetId: own.id,
      gridSize: 100,
      gridOffsetX: 20,
      gridOffsetY: 30,
    });
    expect(accepted.type).toBe("board.accepted");
    expect(await t.handle.scenes.get(sceneId)).toMatchObject({
      mapAssetId: own.id,
      gridSize: 100,
      gridOffsetX: 20,
      gridOffsetY: 30,
    });
    for (const client of [player, tv]) {
      const event = await client.next((m) => m.type === "scene.updated");
      expect(PublicBoardEventSchema.safeParse(event).success).toBe(true);
      expect(event.scene).toEqual({
        mapAssetId: own.id,
        viewRect: null,
        gridSize: 100,
        gridOffsetX: 20,
        gridOffsetY: 30,
        gridVisible: true,
      });
    }

    // 3. Taking the map away: the table is told too.
    const removed = await change(master, {
      type: "scene.update",
      mapAssetId: null,
    });
    expect(removed.type).toBe("board.accepted");
    expect((await t.handle.scenes.get(sceneId))!.mapAssetId).toBeNull();
    for (const client of [player, tv]) {
      const event = await client.next(
        (m) =>
          m.type === "scene.updated" &&
          (m.scene as { mapAssetId: unknown }).mapAssetId === null,
      );
      expect(event.scene).toMatchObject({ mapAssetId: null, gridSize: 100 });
    }
  });

  test("a map or grid change on a scene that is not shown reaches neither players nor displays, and its image stays hidden", async () => {
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    const { credential } = await pairDisplay();
    const tv = await screen(credential);
    const backstage = await t.handle.scenes.create(roomId, { name: "Sótano" });
    const secretMap = await image(roomId, gm.id!);
    const marks = [player.messages.length, tv.messages.length];
    master.send({
      type: "scene.update",
      roomId,
      sceneId: backstage.id,
      requestId: "bk-map",
      expectedRevision: await revision(backstage.id),
      mapAssetId: secretMap.id,
      gridSize: 64,
      gridOffsetX: 7,
    });
    expect((await answer(master, "bk-map")).type).toBe("board.accepted");
    await player.barrier();
    await tv.barrier();
    expect(player.since(marks[0]!)).toEqual([]);
    expect(tv.since(marks[1]!)).toEqual([]);
    for (const client of [player, tv]) {
      expect(client.raw.join("")).not.toContain(secretMap.id);
    }
    // The image itself is the master's alone until its scene is shown.
    const asPlayer = await t.call(
      ana.cookie,
      "GET",
      `/api/assets/${secretMap.id}`,
    );
    expect(asPlayer.status).toBe(404);

    // Shown, the same map and grid reach the table in the scene's snapshot.
    await t.handle.scenes.show(roomId, backstage.id);
    const late = await member(ana.cookie);
    const snapshot = late.messages.find((m) => m.type === "scene.snapshot")!;
    expect(snapshot.scene).toMatchObject({
      mapAssetId: secretMap.id,
      gridSize: 64,
      gridOffsetX: 7,
    });
  });
});

describe("the zone the screen shows (F4-12)", () => {
  const zone = { x: 100, y: 50, width: 400, height: 300 };
  const answerTo = (client: Client, requestId: string) =>
    client.next(
      (m) =>
        (m.type === "board.accepted" || m.type === "board.rejected") &&
        m.requestId === requestId,
      `the answer to ${requestId}`,
    );

  async function map(width = 800, height = 600) {
    return t.handle.assets.create({
      roomId,
      mimeType: "image/png",
      width,
      height,
      sizeBytes: 10,
      path: `assets/${crypto.randomUUID()}.png`,
      uploadedBy: gm.id!,
    });
  }

  test("the game master sets and clears it, with or without a revision; the table is told as public data", async () => {
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    const { credential } = await pairDisplay();
    const tv = await screen(credential);

    // With the revision the client holds.
    master.send({
      type: "display.view",
      roomId,
      sceneId,
      requestId: "z-1",
      expectedRevision: await revision(),
      rect: zone,
    });
    expect((await answerTo(master, "z-1")).type).toBe("board.accepted");
    expect(sceneViewRect((await t.handle.scenes.get(sceneId))!)).toEqual(zone);
    for (const client of [master, player, tv]) {
      const event = await client.next((m) => m.type === "scene.updated");
      expect((event.scene as { viewRect: unknown }).viewRect).toEqual(zone);
    }
    for (const client of [player, tv]) {
      const event = client.messages.findLast(
        (m) => m.type === "scene.updated",
      )!;
      expect(PublicBoardEventSchema.safeParse(event).success).toBe(true);
      expect(event.scene).not.toHaveProperty("name");
    }

    // Without a revision: it applies to the scene as it is.
    master.send({
      type: "display.view",
      roomId,
      sceneId,
      requestId: "z-2",
      rect: { x: 0, y: 0, width: 64, height: 64 },
    });
    expect((await answerTo(master, "z-2")).type).toBe("board.accepted");
    expect(sceneViewRect((await t.handle.scenes.get(sceneId))!)).toEqual({
      x: 0,
      y: 0,
      width: 64,
      height: 64,
    });

    // A stale revision is refused, to the sender only.
    const mark = [player.messages.length, tv.messages.length];
    master.send({
      type: "display.view",
      roomId,
      sceneId,
      requestId: "z-3",
      expectedRevision: 0,
      rect: zone,
    });
    const stale = await answerTo(master, "z-3");
    expect(stale).toMatchObject({ type: "board.rejected", reason: "conflict" });
    await player.barrier();
    await tv.barrier();
    expect(player.since(mark[0]!)).toEqual([]);
    expect(tv.since(mark[1]!)).toEqual([]);

    // `null`: the whole map again; a screen that connects later gets it in its snapshot.
    master.send({
      type: "display.view",
      roomId,
      sceneId,
      requestId: "z-4",
      rect: null,
    });
    expect((await answerTo(master, "z-4")).type).toBe("board.accepted");
    for (const client of [player, tv]) {
      await client.next(
        (m) =>
          m.type === "scene.updated" &&
          (m.scene as { viewRect: unknown }).viewRect === null,
      );
    }
    await t.handle.scenes.update(sceneId, await revision(), { viewRect: zone });
    const late = await screen(credential);
    const snapshot = late.messages.find((m) => m.type === "scene.snapshot")!;
    expect(PublicBoardEventSchema.safeParse(snapshot).success).toBe(true);
    expect((snapshot.scene as { viewRect: unknown }).viewRect).toEqual(zone);
  });

  test("a player, a display and an outsider cannot set it: nothing is saved and nobody is told", async () => {
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    const { credential } = await pairDisplay();
    const tv = await screen(credential);
    const outsider = await connect("/ws", { cookie: eve.cookie });
    outsider.send({ type: "room.subscribe", roomId });
    const before = await t.handle.scenes.get(sceneId);
    const marks = [
      master.messages.length,
      player.messages.length,
      tv.messages.length,
    ];
    const intent = {
      type: "display.view",
      roomId,
      sceneId,
      requestId: "evil",
      expectedRevision: before!.revision,
      rect: zone,
    };
    player.send(intent);
    tv.send(intent);
    outsider.send(intent);
    for (const client of [master, player, tv, outsider]) await client.barrier();
    expect(await t.handle.scenes.get(sceneId)).toEqual(before!);
    expect(master.since(marks[0]!)).toEqual([]);
    expect(player.since(marks[1]!)).toEqual([]);
    expect(tv.since(marks[2]!)).toEqual([]);
    expect(outsider.messages.some((m) => m.type === "board.rejected")).toBe(
      false,
    );
  });

  test("a zone outside the map is rejected; one at its edge is saved; a map-less scene takes any zone", async () => {
    const master = await member(gm.cookie);
    const picture = await map(800, 600);
    expect(
      (await change(master, { type: "scene.update", mapAssetId: picture.id }))
        .type,
    ).toBe("board.accepted");
    const send = async (id: string, rect: unknown) => {
      master.send({
        type: "display.view",
        roomId,
        sceneId,
        requestId: id,
        rect,
      });
      return answerTo(master, id);
    };
    const outside = await send("o-1", {
      x: 500,
      y: 0,
      width: 400,
      height: 100,
    });
    expect(outside).toMatchObject({
      type: "board.rejected",
      reason: "invalid_zone",
    });
    expect(sceneViewRect((await t.handle.scenes.get(sceneId))!)).toBeNull();
    const edge = await send("o-2", { x: 400, y: 300, width: 400, height: 300 });
    expect(edge.type).toBe("board.accepted");
    expect(sceneViewRect((await t.handle.scenes.get(sceneId))!)).toEqual({
      x: 400,
      y: 300,
      width: 400,
      height: 300,
    });
    // Without a map there is no edge to cross.
    expect(
      (await change(master, { type: "scene.update", mapAssetId: null })).type,
    ).toBe("board.accepted");
    expect(
      (await send("o-3", { x: -50, y: 9000, width: 400, height: 300 })).type,
    ).toBe("board.accepted");
  });

  test("a zone that is too small, not finite or too large is ignored: nothing is saved", async () => {
    const master = await member(gm.cookie);
    const before = await t.handle.scenes.get(sceneId);
    const base = { type: "display.view", roomId, sceneId, requestId: "bad" };
    for (const rect of [
      { x: 0, y: 0, width: 7, height: 100 },
      { x: 0, y: 0, width: 100, height: 0 },
      { x: 0, y: 0, width: -5, height: 100 },
      { x: "0", y: 0, width: 100, height: 100 },
      { x: 0, y: 0, width: 100, height: 100, extra: true },
      { x: 0, y: 0, width: 2_000_000, height: 100 },
      { x: null, y: 0, width: 100, height: 100 },
    ]) {
      master.send({ ...base, rect });
    }
    // JSON cannot carry NaN or Infinity, but a number that overflows reads as Infinity.
    master.sendRaw(
      `{"type":"display.view","roomId":"${roomId}","sceneId":"${sceneId}","requestId":"bad","rect":{"x":1e999,"y":0,"width":100,"height":100}}`,
    );
    await master.barrier();
    expect(
      master.messages.some(
        (m) => m.type === "board.rejected" || m.type === "board.accepted",
      ),
    ).toBe(false);
    expect(await t.handle.scenes.get(sceneId)).toEqual(before!);
  });

  test("the zone of a scene that is not shown reaches neither players nor displays until it is shown", async () => {
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    const { credential } = await pairDisplay();
    const tv = await screen(credential);
    const backstage = await t.handle.scenes.create(roomId, { name: "Sótano" });
    const marks = [player.messages.length, tv.messages.length];
    master.send({
      type: "display.view",
      roomId,
      sceneId: backstage.id,
      requestId: "bk-zone",
      rect: zone,
    });
    expect((await answerTo(master, "bk-zone")).type).toBe("board.accepted");
    await player.barrier();
    await tv.barrier();
    expect(player.since(marks[0]!)).toEqual([]);
    expect(tv.since(marks[1]!)).toEqual([]);

    master.send({
      type: "scene.show",
      roomId,
      sceneId: backstage.id,
      requestId: "show",
    });
    for (const client of [player, tv]) {
      const snapshot = await client.next(
        (m) => m.type === "scene.snapshot" && m.sceneId === backstage.id,
      );
      expect((snapshot.scene as { viewRect: unknown }).viewRect).toEqual(zone);
    }
  });
});

describe("leaving and sessions", () => {
  test("removing a member closes their socket with 4403 and they get nothing more", async () => {
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    const res = await t.call(
      gm.cookie,
      "DELETE",
      `/api/rooms/${roomId}/members/${ana.id}`,
    );
    expect(res.status).toBe(200);
    expect(await player.closeCode).toBe(CLOSE_CODES.forbidden);
    const mark = player.messages.length;
    await change(master, visible);
    expect(player.since(mark)).toEqual([]);
    // Coming back is refused like a room that does not exist.
    const again = await connect("/ws", { cookie: ana.cookie });
    again.send({ type: "room.subscribe", roomId });
    await again.barrier();
    expect(again.messages).toEqual([]);
  });

  test("handing over the game master role closes both sockets so they reconnect with their new view", async () => {
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    const res = await t.call(
      gm.cookie,
      "POST",
      `/api/rooms/${roomId}/transfer-gm`,
      {
        userId: ana.id,
      },
    );
    expect(res.status).toBe(200);
    expect(await master.closeCode).toBe(CLOSE_CODES.forbidden);
    expect(await player.closeCode).toBe(CLOSE_CODES.forbidden);
  });

  test("signing out closes only the sockets of that session; the user's other session stays live", async () => {
    const signIn = await t.signIn("gm@example.com");
    const otherCookie = signIn.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    expect(otherCookie).not.toBe(gm.cookie);
    const first = await member(gm.cookie);
    const firstToo = await member(gm.cookie);
    const second = await member(otherCookie);

    const out = await t.call(gm.cookie, "POST", "/api/auth/sign-out", {});
    expect(out.status).toBe(200);
    expect(await first.closeCode).toBe(CLOSE_CODES.sessionEnded);
    expect(await firstToo.closeCode).toBe(CLOSE_CODES.sessionEnded);
    expect(second.isOpen()).toBe(true);

    // The other session keeps the board and the roll notices.
    expect((await change(second, visible)).type).toBe("board.accepted");
    const roll = await t.call(otherCookie, "POST", "/api/rolls", {
      requestId: "roll-after-sign-out",
      roomId,
      formula: "1d20",
    });
    expect(roll.status).toBe(201);
    await second.next((m) => m.type === "roll.new");
  });

  test("a socket whose session expired is closed at the next send and gets nothing", async () => {
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    const context = await t.auth.$context;
    const [session] = await context.internalAdapter.listSessions(ana.id!);
    await context.internalAdapter.updateSession(session!.token, {
      expiresAt: new Date(Date.now() - 1000),
    });
    now += SESSION_RECHECK_MS + 1;
    const mark = player.messages.length;
    await change(master, visible);
    expect(await player.closeCode).toBe(CLOSE_CODES.sessionEnded);
    expect(player.since(mark)).toEqual([]);
    expect(master.isOpen()).toBe(true);
  });

  test("a game master whose session expired cannot send changes any more", async () => {
    const master = await member(gm.cookie);
    const context = await t.auth.$context;
    const [session] = await context.internalAdapter.listSessions(gm.id!);
    await context.internalAdapter.updateSession(session!.token, {
      expiresAt: new Date(Date.now() - 1000),
    });
    now += SESSION_RECHECK_MS + 1;
    const before = await revision();
    master.send({
      ...visible,
      roomId,
      sceneId,
      requestId: "after-expiry",
      expectedRevision: before,
    });
    expect(await master.closeCode).toBe(CLOSE_CODES.sessionEnded);
    expect(await revision()).toBe(before);
    expect(await tokenIds()).toEqual([]);
    expect(master.messages.some((m) => m.requestId === "after-expiry")).toBe(
      false,
    );
  });
});

describe("limits", () => {
  test("a frame above the size limit closes the socket with 1009; one at the limit is fine", async () => {
    const client = await member(gm.cookie);
    const ping = '{"type":"ping"}';
    client.sendRaw(ping + " ".repeat(MAX_MESSAGE_BYTES - ping.length));
    await client.barrier();
    expect(client.isOpen()).toBe(true);
    client.sendRaw(ping + " ".repeat(MAX_MESSAGE_BYTES - ping.length + 1));
    expect(await client.closeCode).toBe(CLOSE_CODES.messageTooBig);
  });

  test("with the production socket settings (index.ts) Bun refuses the frame itself, with the same code", async () => {
    await server.stop(true);
    server = Bun.serve({
      port: 0,
      fetch: t.app.fetch,
      websocket: { ...websocket, maxPayloadLength: MAX_MESSAGE_BYTES },
    });
    const client = await member(gm.cookie);
    const ping = '{"type":"ping"}';
    client.sendRaw(ping + " ".repeat(MAX_MESSAGE_BYTES - ping.length));
    await client.barrier();
    expect(client.isOpen()).toBe(true);
    client.sendRaw(ping + " ".repeat(MAX_MESSAGE_BYTES - ping.length + 1));
    expect(await client.closeCode).toBe(CLOSE_CODES.messageTooBig);
  });

  test("above the messages per second they are dropped; if it goes on, the socket is closed", async () => {
    const client = await member(gm.cookie);
    now += 1000;
    const before = client.pongs();
    // One second's worth plus one, all at the same instant: the extra one is dropped.
    for (let i = 0; i < MAX_MESSAGES_PER_SECOND + 1; i++) {
      client.send({ type: "ping" }, 0);
    }
    for (
      let i = 0;
      i < 200 && client.pongs() - before < MAX_MESSAGES_PER_SECOND;
      i++
    ) {
      await Bun.sleep(5);
    }
    now += 1000;
    await client.barrier();
    expect(client.pongs() - before).toBe(MAX_MESSAGES_PER_SECOND + 1);
    expect(client.isOpen()).toBe(true);

    // Invalid messages count too, and a flood closes the socket.
    now += 1000;
    for (
      let i = 0;
      i < MAX_MESSAGES_PER_SECOND + MAX_DROPPED_PER_SECOND + 1;
      i++
    ) {
      client.sendRaw("not json", 0);
    }
    expect(await client.closeCode).toBe(CLOSE_CODES.tooManyMessages);
  });
});

describe("dragging", () => {
  test("positions in between are relayed at a limited rate and not saved; the final move is", async () => {
    const master = await member(gm.cookie);
    const otherTab = await member(gm.cookie);
    const player = await member(ana.cookie);
    await change(master, visible);
    const id = (
      (await master.next((m) => m.type === "token.created")).token as {
        id: string;
      }
    ).id;
    await change(master, hidden);
    const secret = (
      (await master.next((m) => m.type === "token.created")).token as {
        id: string;
      }
    ).id;
    await player.barrier();
    const mark = player.messages.length;
    const tabMark = otherTab.messages.length;
    const drag = (tokenId: string, x: number) =>
      master.send({ type: "token.drag", roomId, sceneId, tokenId, x, y: 0 }, 0);

    // Three in the same instant: only the first goes out.
    drag(id, 1);
    drag(id, 2);
    drag(id, 3);
    // The server reads the clock when it handles them: let it, then move the clock.
    await master.barrier();
    now += DRAG_INTERVAL_MS;
    drag(id, 4);
    drag(secret, 5);
    drag("no-such-token", 6);
    await master.barrier();
    await player.barrier();
    await otherTab.barrier();

    const relayed = player.since(mark);
    expect(relayed.map((m) => [m.type, m.tokenId, m.x])).toEqual([
      ["token.dragged", id, 1],
      ["token.dragged", id, 4],
    ]);
    // Not numbered: the next real change follows the last number without a gap.
    expect(relayed.every((m) => !("seq" in m))).toBe(true);
    // The other game master tab sees the hidden one move too; the sender does not get its own.
    expect(otherTab.since(tabMark).map((m) => [m.tokenId, m.x])).toEqual([
      [id, 1],
      [id, 4],
      [secret, 5],
    ]);
    expect(master.messages.some((m) => m.type === "token.dragged")).toBe(false);
    // Nothing was saved.
    const saved = await t.handle.scenes.listTokens(sceneId);
    expect(saved.find((x) => x.id === id)).toMatchObject({ x: 1, y: 2 });

    const final = await change(master, {
      type: "token.move",
      tokenId: id,
      x: 9,
      y: 0,
    });
    expect(final.type).toBe("board.accepted");
    const updated = await player.next((m) => m.type === "token.updated");
    expect(updated.token).toMatchObject({ id, x: 9, y: 0 });
    expect(updated.seq).toBe(2);
    expect(
      (await t.handle.scenes.listTokens(sceneId)).find((x) => x.id === id),
    ).toMatchObject({
      x: 9,
    });
  });
});

describe("rejections", () => {
  test("a stale revision is answered only to its sender, with nothing saved or broadcast", async () => {
    const master = await member(gm.cookie);
    const otherTab = await member(gm.cookie);
    const player = await member(ana.cookie);
    await change(master, visible);
    const id = (
      (await master.next((m) => m.type === "token.created")).token as {
        id: string;
      }
    ).id;
    await otherTab.barrier();
    await player.barrier();
    const marks = [otherTab.messages.length, player.messages.length];
    const stale = (await revision()) - 1;
    master.send({
      type: "token.move",
      roomId,
      sceneId,
      tokenId: id,
      x: 40,
      y: 40,
      requestId: "stale-1",
      expectedRevision: stale,
    });
    const answer = await master.next((m) => m.requestId === "stale-1");
    expect(answer).toEqual({
      type: "board.rejected",
      roomId,
      sceneId,
      requestId: "stale-1",
      reason: "conflict",
    });
    await otherTab.barrier();
    await player.barrier();
    expect(otherTab.since(marks[0]!)).toEqual([]);
    expect(player.since(marks[1]!)).toEqual([]);
    expect((await t.handle.scenes.listTokens(sceneId))[0]).toMatchObject({
      x: 1,
      y: 2,
    });

    // A missing token is rejected the same way.
    const missing = await change(master, {
      type: "token.remove",
      tokenId: "no-such-token",
    });
    expect(missing).toMatchObject({
      type: "board.rejected",
      reason: "not_found",
    });
    // And the game master can ask for the scene again.
    master.send({ type: "board.sync", roomId, sceneId });
    const snapshot = await master.next(
      (m) =>
        m.type === "scene.snapshot" &&
        (m.scene as { revision: number }).revision === 2,
    );
    expect((snapshot.scene as { tokens: unknown[] }).tokens).toHaveLength(1);
  });

  test("invalid messages and events sent by a client are ignored: no broadcast, socket open", async () => {
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    await player.barrier();
    const mark = player.messages.length;
    const gmMark = master.messages.length;
    const rev = await revision();
    master.sendRaw("not json");
    master.sendRaw("[1,2,3]");
    master.sendRaw(new Uint8Array([1, 2, 3]));
    master.send({ type: "token.add", roomId, sceneId });
    master.send({
      ...visible,
      roomId,
      sceneId,
      requestId: "has space",
      expectedRevision: rev,
    });
    master.send({
      ...visible,
      roomId,
      sceneId,
      requestId: "r1",
      expectedRevision: rev,
      extra: 1,
    });
    // Events are for clients to receive, never to send.
    master.send({
      type: "token.created",
      roomId,
      sceneId,
      seq: 1,
      token: {
        id: "t",
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        name: "Fake",
        color: "red",
        assetId: null,
      },
    });
    master.send({
      type: "scene.snapshot",
      roomId,
      sceneId,
      seq: 0,
      scene: {
        mapAssetId: null,
        gridSize: 1,
        gridOffsetX: 0,
        gridOffsetY: 0,
        tokens: [],
        drawings: [],
      },
    });
    master.send({
      type: "board.accepted",
      roomId,
      sceneId,
      requestId: "r",
      revision: 9,
    });
    master.send({ type: "room.subscribed", roomId });
    await master.barrier();
    await player.barrier();
    expect(master.isOpen()).toBe(true);
    expect(master.since(gmMark)).toEqual([]);
    expect(player.since(mark)).toEqual([]);
    expect(await tokenIds()).toEqual([]);
    expect(await revision()).toBe(rev);
  });
});

describe("displays", () => {
  test("a display connects with its credential, sees only the public view and cannot write", async () => {
    const { credential } = await pairDisplay();
    const master = await member(gm.cookie);
    await change(master, hidden);
    await change(master, visible);
    const tv = await screen(credential);
    const snapshot = tv.messages.find((m) => m.type === "scene.snapshot")!;
    expect(PublicBoardEventSchema.safeParse(snapshot).success).toBe(true);
    expect(
      (snapshot.scene as { tokens: { name: string }[] }).tokens.map(
        (x) => x.name,
      ),
    ).toEqual(["Goblin"]);

    const before = await revision();
    tv.send({
      ...visible,
      roomId,
      sceneId,
      requestId: "tv-1",
      expectedRevision: before,
    });
    tv.send({ type: "scene.show", roomId, sceneId: null, requestId: "tv-2" });
    tv.send({ type: "room.subscribe", roomId });
    await tv.barrier();
    expect(await revision()).toBe(before);
    expect((await t.handle.scenes.getShown(roomId))?.id).toBe(sceneId);
    // It may ask for the scene again.
    const mark = tv.messages.length;
    tv.send({ type: "board.sync", roomId });
    await tv.barrier();
    expect(tv.since(mark).map((m) => m.type)).toEqual(["scene.snapshot"]);

    // Bad or missing credentials, or another origin, get no socket at all.
    await expect(connect("/ws/display", {})).rejects.toThrow();
    await expect(
      connect("/ws/display", { cookie: `${DISPLAY_COOKIE}=${randomToken()}` }),
    ).rejects.toThrow();
    await expect(
      connect("/ws/display", {
        cookie: `${DISPLAY_COOKIE}=${credential}`,
        origin: "https://evil.example",
      }),
    ).rejects.toThrow();
    // A user's session is not a display credential.
    await expect(
      connect("/ws/display", { cookie: gm.cookie }),
    ).rejects.toThrow();
  });

  test("revoking a connected display cuts it before it gets anything else", async () => {
    const { display, credential } = await pairDisplay();
    const master = await member(gm.cookie);
    const tv = await screen(credential);
    expect(await t.handle.displays.revoke(display.id)).toBe(true);
    const mark = tv.messages.length;
    await change(master, visible);
    expect(await tv.closeCode).toBe(CLOSE_CODES.forbidden);
    expect(tv.since(mark)).toEqual([]);
    await expect(screen(credential)).rejects.toThrow();
  });

  test("the registry closes a display's socket at once (for F4-11's revoke)", async () => {
    const { display, credential } = await pairDisplay();
    const tv = await screen(credential);
    expect(registry.closeDisplay(display.id)).toBe(1);
    expect(await tv.closeCode).toBe(CLOSE_CODES.forbidden);
  });
});

/** What a client holds, rebuilt only from the events it received, as `core` shapes it. */
class View {
  seq = -1;
  gaps = 0;
  fields: Record<string, unknown> = {};
  revision: number | undefined;
  tokens = new Map<string, { id: string }>();
  drawings = new Map<string, { id: string }>();

  apply(m: Message) {
    if (m.type === "scene.snapshot") {
      const scene = m.scene as Record<string, unknown> & {
        tokens: { id: string }[];
        drawings: { id: string }[];
      };
      const { tokens, drawings, revision, ...fields } = scene;
      this.fields = fields;
      this.revision = revision as number | undefined;
      this.tokens = new Map(tokens.map((x) => [x.id, x]));
      this.drawings = new Map(drawings.map((x) => [x.id, x]));
      this.seq = m.seq as number;
      return;
    }
    if (typeof m.seq !== "number" || m.type === "scene.created") return;
    if (m.seq !== this.seq + 1) this.gaps += 1;
    this.seq = m.seq;
    switch (m.type) {
      case "scene.updated":
        this.fields = { ...this.fields, ...(m.scene as object) };
        break;
      case "token.created":
      case "token.updated": {
        const token = m.token as { id: string };
        this.tokens.set(token.id, token);
        break;
      }
      case "token.removed":
        this.tokens.delete(m.tokenId as string);
        break;
      case "drawing.created":
      case "drawing.updated": {
        const drawing = m.drawing as { id: string };
        this.drawings.set(drawing.id, drawing);
        break;
      }
      case "drawing.removed":
        this.drawings.delete(m.drawingId as string);
        break;
    }
  }

  state() {
    const byId = (a: { id: string }, b: { id: string }) =>
      a.id < b.id ? -1 : 1;
    return {
      ...this.fields,
      tokens: [...this.tokens.values()].sort(byId),
      drawings: [...this.drawings.values()].sort(byId),
    };
  }
}

const viewOf = (client: Client, from = 0) => {
  const view = new View();
  for (const m of client.messages.slice(from)) view.apply(m);
  return view;
};

describe("a hundred changes with a disconnection", () => {
  test("a client that drops halfway and comes back ends with the same state as the others", async () => {
    const master = await member(gm.cookie);
    const watcher = await member(gm.cookie);
    const steady = await member(ana.cookie);
    const { credential } = await pairDisplay();
    const tv = await screen(credential);
    let flaky = await member(ana.cookie);
    let flakyGm = await member(gm.cookie);
    let flakyMark = 0;
    let flakyGmMark = 0;

    // A seeded walk over the intents, so a failure can be replayed.
    let seed = 42;
    const rng = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed / 2 ** 31;
    };
    const known: string[] = [];
    const drawings: string[] = [];
    /** Tokens the table may have seen at some point: created or updated visible. */
    const everVisible = new Set<string>();
    const updatedVisible: string[] = [];
    let accepted = 0;
    for (let i = 0; i < 100; i++) {
      if (i === 40) {
        flaky.close();
        flakyGm.close();
        await flaky.closeCode;
        await flakyGm.closeCode;
      }
      if (i === 70) {
        flaky = await member(ana.cookie);
        flakyGm = await member(gm.cookie);
        flakyMark = flaky.messages.findIndex(
          (m) => m.type === "scene.snapshot",
        );
        flakyGmMark = flakyGm.messages.findIndex(
          (m) => m.type === "scene.snapshot",
        );
      }
      const pick = <T>(list: T[]) => list[Math.floor(rng() * list.length)]!;
      const roll = rng();
      let intent: Record<string, unknown>;
      if (known.length < 3 || roll < 0.25) {
        intent = {
          ...visible,
          name: `T${i}`,
          hidden: rng() < 0.4,
          x: i,
          y: -i,
        };
      } else if (roll < 0.5) {
        intent = {
          type: "token.move",
          tokenId: pick(known),
          x: rng() * 100,
          y: rng() * 100,
        };
      } else if (roll < 0.65) {
        const tokenId = pick(known);
        const hide = rng() < 0.5;
        if (!hide) updatedVisible.push(tokenId);
        intent = { type: "token.update", tokenId, hidden: hide };
      } else if (roll < 0.72) {
        intent = {
          type: "token.update",
          tokenId: pick(known),
          name: `R${i}`,
          color: "#123",
        };
      } else if (roll < 0.8 && known.length > 3) {
        const id = pick(known);
        known.splice(known.indexOf(id), 1);
        intent = { type: "token.remove", tokenId: id };
      } else if (roll < 0.88 || drawings.length === 0) {
        intent = {
          type: "drawing.add",
          data: { kind: "line", from: [0, i], to: [i, 0] },
          color: "#000",
          thickness: 1,
          hidden: rng() < 0.3,
        };
      } else if (roll < 0.95) {
        intent = {
          type: "drawing.update",
          drawingId: pick(drawings),
          hidden: rng() < 0.5,
        };
      } else {
        intent = { type: "scene.update", gridSize: 1 + Math.floor(rng() * 5) };
      }
      // Every change goes through the game master's socket; drags in between too.
      if (known.length > 0 && rng() < 0.3) {
        master.send({
          type: "token.drag",
          roomId,
          sceneId,
          tokenId: pick(known),
          x: 0,
          y: 0,
        });
      }
      now += 200;
      const answer = await change(master, intent);
      expect(answer.type).toBe("board.accepted");
      accepted += 1;
      if (intent.type === "token.add") {
        const created = await master.next(
          (m) =>
            m.type === "token.created" &&
            (m.token as { name: string }).name === `T${i}`,
        );
        const token = created.token as { id: string; hidden: boolean };
        known.push(token.id);
        if (!token.hidden) everVisible.add(token.id);
      }
      if (intent.type === "drawing.add") {
        const created = await master.next(
          (m) =>
            m.type === "drawing.created" &&
            JSON.stringify((m.drawing as { data: unknown }).data).includes(
              `[0,${i}]`,
            ),
        );
        drawings.push((created.drawing as { id: string }).id);
      }
    }
    expect(accepted).toBe(100);
    for (const client of [master, watcher, steady, tv, flaky, flakyGm]) {
      await client.barrier();
    }

    const board = await stored();
    const expectedPublic = publicScene(board);
    const expectedGm = (() => {
      const { revision: _revision, ...rest } = gmScene(board);
      const byId = (a: { id: string }, b: { id: string }) =>
        a.id < b.id ? -1 : 1;
      return {
        ...rest,
        tokens: [...rest.tokens].sort(byId),
        drawings: [...rest.drawings].sort(byId),
      };
    })();

    for (const client of [steady, tv]) {
      const view = viewOf(client);
      expect(view.gaps).toBe(0);
      expect(view.state()).toEqual(expectedPublic);
    }
    const back = viewOf(flaky, flakyMark);
    expect(back.gaps).toBe(0);
    expect(back.state()).toEqual(expectedPublic);
    expect(back.state()).toEqual(viewOf(steady).state());
    expect(back.seq).toBe(viewOf(steady).seq);

    const gmView = viewOf(watcher);
    expect(gmView.gaps).toBe(0);
    const { revision: _r, ...gmState } = gmView.state() as Record<
      string,
      unknown
    >;
    expect(gmState).toEqual(expectedGm);
    const gmBack = viewOf(flakyGm, flakyGmMark);
    expect(gmBack.gaps).toBe(0);
    const { revision: _r2, ...gmBackState } = gmBack.state() as Record<
      string,
      unknown
    >;
    expect(gmBackState).toEqual(expectedGm);

    // A token that was never visible never reached the table, on the way or at the end.
    for (const id of updatedVisible) everVisible.add(id);
    const neverShown = board.tokens.filter(
      (x) => x.hidden && !everVisible.has(x.id),
    );
    expect(neverShown.length).toBeGreaterThan(0);
    for (const token of neverShown) {
      for (const client of [steady, tv, flaky]) {
        expect(client.raw.join("\n")).not.toContain(token.id);
      }
    }
  });
});

describe("tokens (F4-8)", () => {
  async function created(master: Client, input: Record<string, unknown>) {
    await change(master, input);
    const event = await master.next((m) => m.type === "token.created");
    return (event.token as { id: string }).id;
  }

  test("add, move, change, hide, show and delete: saved, and told to the game master, player and display as each may know", async () => {
    const { credential } = await pairDisplay();
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    const tv = await screen(credential);
    const mark = [player.messages.length, tv.messages.length];

    // Add: everybody sees a visible token.
    const id = await created(master, visible);
    // Move, change size, name and colour.
    expect(
      (await change(master, { type: "token.move", tokenId: id, x: 140, y: 70 }))
        .type,
    ).toBe("board.accepted");
    expect(
      (
        await change(master, {
          type: "token.update",
          tokenId: id,
          width: 2,
          height: 2,
          name: "Orc",
          color: "#f00",
        })
      ).type,
    ).toBe("board.accepted");
    expect((await t.handle.scenes.listTokens(sceneId))[0]).toMatchObject({
      id,
      x: 140,
      y: 70,
      width: 2,
      height: 2,
      name: "Orc",
      color: "#f00",
      hidden: false,
    });

    // Hide it: to the table it is as if it were deleted, and it never says hidden.
    await change(master, { type: "token.update", tokenId: id, hidden: true });
    await player.next((m) => m.type === "token.removed" && m.tokenId === id);
    await tv.next((m) => m.type === "token.removed" && m.tokenId === id);
    expect((await t.handle.scenes.listTokens(sceneId))[0]).toMatchObject({
      hidden: true,
    });
    // While hidden, changes are invisible to the table.
    await change(master, { type: "token.move", tokenId: id, x: 3, y: 3 });
    await change(master, {
      type: "token.update",
      tokenId: id,
      name: "Secret Orc",
    });
    await player.barrier();
    await tv.barrier();
    const quiet = [player, tv].map((c, i) =>
      c.since(mark[i]!).map((m) => m.type),
    );
    expect(quiet).toEqual([
      ["token.created", "token.updated", "token.updated", "token.removed"],
      ["token.created", "token.updated", "token.updated", "token.removed"],
    ]);
    for (const c of [player, tv]) {
      expect(c.raw.join("\n")).not.toContain("Secret Orc");
    }

    // Show it again: it arrives whole, as a new token.
    await change(master, { type: "token.update", tokenId: id, hidden: false });
    const shown = await player.next(
      (m) => m.type === "token.created" && m.seq === 5,
    );
    expect(shown.token).toMatchObject({ name: "Secret Orc", x: 3, y: 3 });
    await tv.next((m) => m.type === "token.created" && m.seq === 5);

    // Delete.
    expect(
      (await change(master, { type: "token.remove", tokenId: id })).type,
    ).toBe("board.accepted");
    await player.next((m) => m.type === "token.removed" && m.seq === 6);
    expect(await tokenIds()).toEqual([]);
  });

  test("a token that is hidden when it is deleted, or hidden from the start, leaves no trace for the table", async () => {
    const { credential } = await pairDisplay();
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    const tv = await screen(credential);
    const mark = [player.messages.length, tv.messages.length];

    const secret = await created(master, hidden);
    await change(master, { type: "token.move", tokenId: secret, x: 9, y: 9 });
    await change(master, { type: "token.remove", tokenId: secret });
    await player.barrier();
    await tv.barrier();
    // Nothing at all: no created, no updated, no removed, and no gap in the numbering.
    expect(player.since(mark[0]!)).toEqual([]);
    expect(tv.since(mark[1]!)).toEqual([]);
    await created(master, visible);
    const first = await player.next((m) => m.type === "token.created");
    expect(first.seq).toBe(1);
  });

  test("a stale revision on add, change or delete is answered to its sender only, and nothing is saved", async () => {
    const master = await member(gm.cookie);
    const otherTab = await member(gm.cookie);
    const player = await member(ana.cookie);
    const id = await created(master, visible);
    await otherTab.barrier();
    await player.barrier();
    const marks = [otherTab.messages.length, player.messages.length];
    const stale = (await revision()) - 1;
    const intents: Record<string, unknown>[] = [
      { ...visible, type: "token.add", name: "Late" },
      { type: "token.update", tokenId: id, name: "Late" },
      { type: "token.remove", tokenId: id },
      { type: "token.move", tokenId: id, x: 50, y: 50 },
    ];
    for (const [i, intent] of intents.entries()) {
      master.send({
        roomId,
        sceneId,
        expectedRevision: stale,
        requestId: `late-${i}`,
        ...intent,
      });
      const answer = await master.next((m) => m.requestId === `late-${i}`);
      expect(answer).toMatchObject({
        type: "board.rejected",
        reason: "conflict",
      });
    }
    await otherTab.barrier();
    await player.barrier();
    expect(otherTab.since(marks[0]!)).toEqual([]);
    expect(player.since(marks[1]!)).toEqual([]);
    expect(await t.handle.scenes.listTokens(sceneId)).toHaveLength(1);
    expect((await t.handle.scenes.listTokens(sceneId))[0]).toMatchObject({
      name: "Goblin",
      x: 1,
    });
  });

  test("a scene holds 500 tokens: the 501st is refused to its sender only", async () => {
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    let rev = await revision();
    for (let i = 0; i < 500; i += 1) {
      const result = await t.handle.scenes.addToken(sceneId, rev, {
        x: i,
        y: 0,
        width: 1,
        height: 1,
        name: `T${i}`,
        color: "#fff",
      });
      if (!result.ok) throw new Error(`token ${i}: ${result.reason}`);
      rev = result.revision;
    }
    await player.barrier();
    const mark = player.messages.length;
    const answer = await change(master, visible);
    expect(answer).toMatchObject({ type: "board.rejected", reason: "limit" });
    await player.barrier();
    expect(player.since(mark)).toEqual([]);
    expect(await tokenIds()).toHaveLength(500);
    // Taking one away makes room again.
    const [first] = await tokenIds();
    await change(master, { type: "token.remove", tokenId: first });
    expect((await change(master, visible)).type).toBe("board.accepted");
  });

  test("a character or an image of another room is refused to the sender only", async () => {
    const master = await member(gm.cookie);
    const other = await t.call(eve.cookie, "POST", "/api/rooms", {
      name: "Otra",
      systemId: "dnd5e",
    });
    const otherRoom = ((await other.json()) as { id: string }).id;
    const foreign = await t.handle.assets.create({
      roomId: otherRoom,
      mimeType: "image/png",
      width: 8,
      height: 8,
      sizeBytes: 10,
      path: `assets/${crypto.randomUUID()}.png`,
      uploadedBy: eve.id!,
    });
    const elsewhere = await t.handle.characters.create({
      ownerId: eve.id!,
      roomId: otherRoom,
      systemId: "dnd5e",
      schemaVersion: 1,
      status: "draft",
      data: {},
    });
    const player = await member(ana.cookie);
    await player.barrier();
    const mark = player.messages.length;
    expect(
      await change(master, { ...visible, assetId: foreign.id }),
    ).toMatchObject({ type: "board.rejected", reason: "invalid_asset" });
    expect(
      await change(master, { ...visible, characterId: elsewhere.id }),
    ).toMatchObject({ type: "board.rejected", reason: "invalid_character" });
    const id = await created(master, visible);
    expect(
      await change(master, {
        type: "token.update",
        tokenId: id,
        assetId: foreign.id,
      }),
    ).toMatchObject({ type: "board.rejected", reason: "invalid_asset" });
    await player.barrier();
    expect(player.since(mark).map((m) => m.type)).toEqual(["token.created"]);
    expect(await tokenIds()).toEqual([id]);
  });

  test("a player cannot add, move, change or delete tokens, and gets no answer", async () => {
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    const id = await created(master, visible);
    await player.barrier();
    const mark = player.messages.length;
    const base = { roomId, sceneId, expectedRevision: await revision() };
    player.send({ ...base, requestId: "p1", ...visible });
    player.send({
      ...base,
      type: "token.move",
      requestId: "p2",
      tokenId: id,
      x: 9,
      y: 9,
    });
    player.send({
      ...base,
      type: "token.update",
      requestId: "p3",
      tokenId: id,
      name: "Mine",
    });
    player.send({
      ...base,
      type: "token.remove",
      requestId: "p4",
      tokenId: id,
    });
    player.send({
      type: "token.drag",
      roomId,
      sceneId,
      tokenId: id,
      x: 5,
      y: 5,
    });
    await player.barrier();
    expect(player.since(mark)).toEqual([]);
    expect(await t.handle.scenes.listTokens(sceneId)).toMatchObject([
      { id, name: "Goblin", x: 1, y: 2 },
    ]);
  });
});

describe("a dungeon", () => {
  const dungeon = {
    name: "La Cripta Callada",
    width: 12,
    height: 5,
    areas: [
      {
        id: 0,
        kind: "room",
        number: 1,
        title: "Entrada",
        note: "Nota uno",
        rects: [[1, 1, 3, 3]],
      },
      {
        id: 1,
        kind: "room",
        number: 2,
        title: "Osario",
        note: "Nota dos",
        rects: [[5, 1, 3, 3]],
      },
    ],
    doors: [{ id: 0, x: 4, y: 2, axis: "x", kind: "locked" }],
    stairs: [{ x: 1, y: 1, axis: "x", down: false }],
    traps: [{ id: 0, x: 6, y: 1 }],
    props: [{ x: 7, y: 3, kind: "chest" }],
  };

  test("the screen gets only what has been revealed, and never a note", async () => {
    const { credential } = await pairDisplay();
    const master = await member(gm.cookie);
    const tv = await screen(credential);
    master.send({
      type: "scene.create",
      roomId,
      requestId: "dg-1",
      name: "Mazmorra",
      dungeon,
    });
    const created = await master.next((m) => m.type === "board.accepted");
    const id = created.sceneId as string;
    master.send({ type: "scene.show", roomId, sceneId: id, requestId: "dg-2" });
    const first = await tv.next(
      (m) => m.type === "scene.snapshot" && m.sceneId === id,
    );
    expect(PublicBoardEventSchema.safeParse(first).success).toBe(true);
    expect(first.scene).toMatchObject({
      mapAssetId: null,
      gridSize: 50,
      dungeon: { doors: [{ x: 4, y: 2, open: false }], props: [] },
    });

    // A monster waiting behind the closed door.
    const onDungeon = async (intent: Record<string, unknown>) => {
      const requestId = `dg-req-${++requests}`;
      master.send({
        roomId,
        sceneId: id,
        expectedRevision: await revision(id),
        ...intent,
        requestId,
      });
      return master.next(
        (m) =>
          (m.type === "board.accepted" || m.type === "board.rejected") &&
          m.requestId === requestId,
      );
    };
    const mark = tv.messages.length;
    await onDungeon({
      ...visible,
      name: "Waiting Ghoul",
      x: 300,
      y: 100,
      width: 50,
      height: 50,
    });
    // Its drag stays with the game master too.
    const monster = (await t.handle.scenes.listTokens(id))[0]!.id;
    master.send({
      type: "token.drag",
      roomId,
      sceneId: id,
      tokenId: monster,
      x: 310,
      y: 100,
    });
    await master.barrier();
    await tv.barrier();
    expect(tv.since(mark)).toEqual([]);

    const unknown = await onDungeon({
      type: "dungeon.set",
      change: { kind: "door", doorId: 7, open: true },
    });
    expect(unknown).toMatchObject({
      type: "board.rejected",
      reason: "not_found",
    });

    await onDungeon({
      type: "dungeon.set",
      change: { kind: "door", doorId: 0, open: true },
    });
    const born = await tv.next((m) => m.type === "token.created");
    expect(born.token).toMatchObject({ name: "Waiting Ghoul" });

    const late = await screen(credential);
    await tv.barrier();
    for (const client of [tv, late]) {
      const all = client.raw.join("");
      for (const leak of ["Nota", "Osario", "Callada", "locked", '"state"']) {
        expect(all).not.toContain(leak);
      }
      for (const message of client.messages) {
        if (
          message.type.startsWith("scene.") ||
          message.type.startsWith("token.")
        ) {
          expect(PublicBoardEventSchema.safeParse(message).success).toBe(true);
        }
      }
    }
    expect(master.raw.join("")).toContain("Nota dos");
  });

  test("a player cannot reveal anything, and the map of a dungeon cannot be swapped", async () => {
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    master.send({
      type: "scene.create",
      roomId,
      requestId: "dg-3",
      name: "Mazmorra",
      dungeon,
    });
    const created = await master.next((m) => m.type === "board.accepted");
    const id = created.sceneId as string;
    player.send({
      type: "dungeon.set",
      roomId,
      sceneId: id,
      requestId: "dg-4",
      change: { kind: "all", revealed: true },
    });
    await player.barrier();
    await master.barrier();
    expect((await t.handle.scenes.get(id))!.dungeonState).toContain(
      '"revealed":[0]',
    );
    master.send({
      type: "scene.update",
      roomId,
      sceneId: id,
      requestId: "dg-5",
      expectedRevision: await revision(id),
      gridSize: 100,
    });
    const refused = await master.next((m) => m.type === "board.rejected");
    expect(refused.reason).toBe("invalid_asset");
  });
});

describe("the places of a kingdom (D-85)", () => {
  const places = [
    {
      id: 0,
      kind: "capital",
      name: "Villa Escondida",
      x: 120,
      y: 80,
      seed: 5,
      coast: true,
      river: false,
    },
    {
      id: 1,
      kind: "ruins",
      name: "Ruinas Calladas",
      x: 300,
      y: 200,
      seed: 6,
      coast: false,
      river: false,
    },
  ];

  /** Sends a `scene.create` as the game master; returns the answer. */
  async function create(master: Client, intent: Record<string, unknown>) {
    const requestId = `pl-${++requests}`;
    master.send({
      type: "scene.create",
      roomId,
      name: "Escena",
      ...intent,
      requestId,
    });
    return master.next(
      (m) =>
        (m.type === "board.accepted" || m.type === "board.rejected") &&
        m.requestId === requestId,
    );
  }

  /** The list of scenes, as a game master that just arrived is told. */
  async function list() {
    const late = await member(gm.cookie);
    return late.messages.find((m) => m.type === "scene.list")!.scenes;
  }

  test("only the game master gets them, also when the kingdom is on the table", async () => {
    const { credential } = await pairDisplay();
    const master = await member(gm.cookie);
    const player = await member(ana.cookie);
    const tv = await screen(credential);
    const kingdom = (await create(master, { name: "Reino", places }))
      .sceneId as string;
    const town = (
      await create(master, {
        name: "Villa Escondida",
        parent: { sceneId: kingdom, placeId: 0 },
      })
    ).sceneId as string;
    master.send({
      type: "scene.show",
      roomId,
      sceneId: kingdom,
      requestId: "pl-show",
    });
    await tv.next((m) => m.type === "scene.snapshot" && m.sceneId === kingdom);
    await player.barrier();
    await tv.barrier();

    for (const client of [player, tv]) {
      const heard = client.raw.join("");
      for (const leak of ["Escondida", "Calladas", "places", "parentId"]) {
        expect(heard).not.toContain(leak);
      }
    }
    const created = master.messages.find(
      (m) => m.type === "scene.created" && m.sceneId === town,
    )!;
    expect(GmBoardEventSchema.safeParse(created).success).toBe(true);
    expect(created.scene).toMatchObject({ parentId: kingdom, placeId: 0 });
    expect(await list()).toContainEqual({
      id: town,
      name: "Villa Escondida",
      parentId: kingdom,
      placeId: 0,
    });
  });

  test("a scene cannot hang from a place or a scene that does not exist", async () => {
    const master = await member(gm.cookie);
    const kingdom = (await create(master, { places })).sceneId as string;
    const other = await t.call(gm.cookie, "POST", "/api/rooms", {
      name: "Otra",
      systemId: "dnd5e",
    });
    const elsewhere = await t.handle.scenes.create(
      ((await other.json()) as { id: string }).id,
      { name: "Ajena" },
    );
    for (const parent of [
      { sceneId: kingdom, placeId: 9 },
      { sceneId: "nope" },
      { sceneId: elsewhere.id },
    ]) {
      expect(await create(master, { parent })).toMatchObject({
        type: "board.rejected",
        reason: "not_found",
      });
    }
    expect(await t.handle.scenes.listByRoom(roomId)).toHaveLength(2);
  });

  test("deleting the kingdom leaves its maps on their own", async () => {
    const master = await member(gm.cookie);
    const kingdom = (await create(master, { places })).sceneId as string;
    const town = (
      await create(master, { parent: { sceneId: kingdom, placeId: 0 } })
    ).sceneId as string;
    master.send({
      type: "scene.remove",
      roomId,
      sceneId: kingdom,
      requestId: "pl-remove",
      expectedRevision: await revision(kingdom),
    });
    await master.next((m) => m.type === "scene.removed");
    expect(await t.handle.scenes.get(town)).toMatchObject({
      parentId: null,
      parentPlaceId: null,
    });
    expect(await list()).toContainEqual({ id: town, name: "Escena" });
  });

  test("a copy keeps the places, and changing the map drops them", async () => {
    const master = await member(gm.cookie);
    const kingdom = (await create(master, { places })).sceneId as string;
    const town = (
      await create(master, { parent: { sceneId: kingdom, placeId: 0 } })
    ).sceneId as string;
    const copy = await t.handle.scenes.duplicate(town, await revision(town));
    expect(copy).toMatchObject({
      scene: { parentId: kingdom, parentPlaceId: null },
    });
    const twin = await t.handle.scenes.duplicate(
      kingdom,
      await revision(kingdom),
    );
    expect(twin.ok && twin.scene.places).toContain("Escondida");

    const asset = await t.handle.assets.create({
      roomId,
      mimeType: "image/png",
      width: 10,
      height: 10,
      sizeBytes: 10,
      path: "assets/other.png",
      uploadedBy: gm.id!,
    });
    master.send({
      type: "scene.update",
      roomId,
      sceneId: kingdom,
      requestId: "pl-map",
      expectedRevision: await revision(kingdom),
      mapAssetId: asset.id,
    });
    await master.next(
      (m) => m.type === "board.accepted" && m.requestId === "pl-map",
    );
    expect((await t.handle.scenes.get(kingdom))!.places).toBeNull();
  });
});
