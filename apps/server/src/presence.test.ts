import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { websocket } from "@hono/bun";
import { hashToken, randomToken } from "@role-manager/db";
import {
  CLOSE_CODES,
  PresenceChangedMessageSchema,
  type PresenceChangedMessage,
} from "@role-manager/protocol";
import { DISPLAY_COOKIE } from "./app";
import { setRegistrationMode } from "./instance-settings";
import { ORIGIN, createTestApp, type TestApp } from "./test-helpers";

/*
 * Presence (F4-13) over real sockets: who is connected to a room, grouped, and what each
 * audience may see. The wait between messages and the idle limit are short here.
 */

const MIN_INTERVAL_MS = 200;
const IDLE_MS = 1500;

interface Client {
  raw: string[];
  presence: PresenceChangedMessage[];
  /** When each presence message arrived. */
  arrivals: number[];
  closeCode: Promise<number>;
  close(): void;
}

let t: TestApp;
let server: ReturnType<typeof Bun.serve>;
let gm: { cookie: string; id?: string };
let ana: { cookie: string; id?: string };
let eve: { cookie: string; id?: string };
let roomId: string;
const open: Client[] = [];
const beats: ReturnType<typeof setInterval>[] = [];

beforeEach(async () => {
  t = createTestApp(undefined, {
    presence: { minIntervalMs: MIN_INTERVAL_MS },
    heartbeat: { idleMs: IDLE_MS, checkMs: 50 },
  });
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
});

afterEach(async () => {
  for (const beat of beats.splice(0)) clearInterval(beat);
  for (const client of open.splice(0)) client.close();
  await server.stop(true);
  await t.close();
});

async function connect(
  path: string,
  cookie: string,
  { silent = false }: { silent?: boolean } = {},
): Promise<{ client: Client; ws: WebSocket }> {
  const ws = new WebSocket(`ws://localhost:${server.port}${path}`, {
    headers: { origin: ORIGIN, cookie },
  } as never);
  const raw: string[] = [];
  const presence: PresenceChangedMessage[] = [];
  const arrivals: number[] = [];
  const closeCode = new Promise<number>((resolve) => {
    ws.onclose = (e) => resolve(e.code);
  });
  ws.onmessage = (e) => {
    const text = String(e.data);
    raw.push(text);
    const message = JSON.parse(text) as { type: string };
    if (message.type === "presence.changed") {
      presence.push(PresenceChangedMessageSchema.parse(message));
      arrivals.push(Date.now());
    }
  };
  await new Promise<void>((resolve, reject) => {
    ws.onopen = () => resolve();
    ws.onerror = () => reject(new Error("connection failed"));
  });
  // A page pings now and then; a silent socket is the one that lost its network.
  if (!silent) {
    beats.push(
      setInterval(() => ws.send(JSON.stringify({ type: "ping" })), 300),
    );
  }
  const client: Client = {
    raw,
    presence,
    arrivals,
    closeCode,
    close: () => ws.close(),
  };
  open.push(client);
  return { client, ws };
}

/** A member's game socket, watching the room. */
async function tab(cookie: string, options?: { silent?: boolean }) {
  const { client, ws } = await connect("/ws", cookie, options);
  ws.send(JSON.stringify({ type: "room.subscribe", roomId }));
  await until(() => client.presence.length > 0, "the first presence");
  return client;
}

async function pairDisplay(label = "TV de la mesa") {
  const credential = randomToken();
  const display = await t.handle.displays.create({
    roomId,
    label,
    credentialHash: hashToken(credential),
  });
  return { display, credential };
}

async function until(ok: () => boolean, what: string, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (ok()) return;
    await Bun.sleep(10);
  }
  throw new Error(`timed out waiting for ${what}`);
}

const last = (client: Client) => client.presence.at(-1)!;
const names = (client: Client) => last(client).people.map((p) => p.name);

describe("who is connected", () => {
  test("two tabs of the same person are one; closing one keeps them, closing the last removes them", async () => {
    const master = await tab(gm.cookie);
    expect(names(master)).toEqual(["gm"]);
    const first = await tab(ana.cookie);
    await until(() => names(master).includes("ana"), "ana to appear");
    const second = await tab(ana.cookie);
    // The second tab changes nothing: still two people, once each.
    await Bun.sleep(MIN_INTERVAL_MS * 3);
    expect(names(master)).toEqual(["gm", "ana"]);
    expect(names(second)).toEqual(["gm", "ana"]);

    first.close();
    await Bun.sleep(MIN_INTERVAL_MS * 3);
    expect(names(master)).toEqual(["gm", "ana"]);

    second.close();
    await until(() => !names(master).includes("ana"), "ana to leave");
    expect(names(master)).toEqual(["gm"]);
  });

  test("a socket that subscribes gets the current presence at once, with roles, the game master first", async () => {
    await tab(ana.cookie);
    const master = await tab(gm.cookie);
    expect(last(master).people).toEqual([
      { userId: gm.id!, name: "gm", role: "gm" },
      { userId: ana.id!, name: "ana", role: "player" },
    ]);
  });

  test("a presence message goes out at most once per interval and groups the changes", async () => {
    const master = await tab(gm.cookie);
    await tab(ana.cookie);
    const guests = await Promise.all([
      t.register("bea@example.com"),
      t.register("cai@example.com"),
    ]);
    for (const guest of guests) {
      await t.handle.rooms.addMember(roomId, guest.id!, "player");
    }
    for (const guest of guests) await tab(guest.cookie);
    await until(() => names(master).length === 4, "everybody");
    // The first message is the answer to its own subscription; the rest are broadcasts.
    const broadcasts = master.arrivals.slice(1);
    const gaps = broadcasts.slice(1).map((at, i) => at - broadcasts[i]!);
    expect(gaps.length).toBeGreaterThan(0);
    for (const gap of gaps)
      expect(gap).toBeGreaterThanOrEqual(MIN_INTERVAL_MS - 30);
  });

  test("a socket lost without a close is dropped once the server finds it silent", async () => {
    const master = await tab(gm.cookie);
    // No pings, no close: like a tablet that lost its wifi.
    const lost = await tab(ana.cookie, { silent: true });
    await until(() => names(master).includes("ana"), "ana to appear");
    const lostAt = Date.now();
    await until(() => !names(master).includes("ana"), "ana to be dropped");
    expect(Date.now() - lostAt).toBeGreaterThanOrEqual(IDLE_MS - 400);
    expect(await lost.closeCode).toBe(CLOSE_CODES.idle);
    // The one that kept pinging stays.
    expect(names(master)).toEqual(["gm"]);
  });
});

describe("who sees what", () => {
  test("the game master sees the screens and whether they are connected; a player does not get that field", async () => {
    const master = await tab(gm.cookie);
    const player = await tab(ana.cookie);
    const { credential } = await pairDisplay("TV de la mesa");
    await pairDisplay("Tablet");
    // Paired but not connected yet.
    const view = await t.handle.displays.listByRoom(roomId);
    expect(view).toHaveLength(2);
    const tv = await connect("/ws/display", `${DISPLAY_COOKIE}=${credential}`);
    await until(
      () => last(master).displays?.some((d) => d.connected) === true,
      "the screen to appear connected",
    );
    expect(last(master).displays?.map((d) => [d.label, d.connected])).toEqual([
      ["Tablet", false],
      ["TV de la mesa", true],
    ]);
    // The player hears of people, not of screens.
    expect("displays" in last(player)).toBe(false);
    expect(player.raw.every((text) => !text.includes("TV de la mesa"))).toBe(
      true,
    );

    tv.client.close();
    await until(
      () => last(master).displays?.every((d) => !d.connected) === true,
      "the screen to show as disconnected",
    );
  });

  test("a screen receives no presence, and an outsider receives nothing", async () => {
    const { credential } = await pairDisplay();
    const tv = await connect("/ws/display", `${DISPLAY_COOKIE}=${credential}`);
    const outsider = await connect("/ws", eve.cookie);
    outsider.ws.send(JSON.stringify({ type: "room.subscribe", roomId }));
    const master = await tab(gm.cookie);
    await tab(ana.cookie);
    await until(() => names(master).includes("ana"), "ana to appear");
    await Bun.sleep(MIN_INTERVAL_MS * 3);
    expect(tv.client.raw.filter((text) => text.includes("presence"))).toEqual(
      [],
    );
    // Not even the news of the room: only the answers to its own pings.
    expect(
      outsider.client.raw.filter((text) => !text.includes("pong")),
    ).toEqual([]);
  });

  test("nothing sent holds an email, a session or a device", async () => {
    const master = await tab(gm.cookie);
    const player = await tab(ana.cookie);
    const { credential } = await pairDisplay();
    await connect("/ws/display", `${DISPLAY_COOKIE}=${credential}`);
    await until(
      () => last(master).displays?.some((d) => d.connected) === true,
      "the screen",
    );
    const sessionTokens = [gm.cookie, ana.cookie].flatMap((cookie) =>
      cookie
        .split("; ")
        .flatMap((pair) => pair.split("=").slice(1))
        .flatMap((value) => decodeURIComponent(value).split(".")),
    );
    for (const client of [master, player]) {
      const everything = client.raw.join("\n");
      expect(everything).not.toContain("@");
      expect(everything).not.toContain("example.com");
      expect(everything.toLowerCase()).not.toContain("user-agent");
      for (const token of sessionTokens) {
        if (token.length > 12) expect(everything).not.toContain(token);
      }
      for (const text of client.raw.filter((m) => m.includes("presence"))) {
        // Exactly the contract: nothing else rides along.
        expect(
          PresenceChangedMessageSchema.safeParse(JSON.parse(text)).success,
        ).toBe(true);
      }
    }
  });
});
