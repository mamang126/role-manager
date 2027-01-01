import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { websocket } from "@hono/bun";
import {
  hashToken,
  randomToken,
  type DrawingRecord,
  type TokenRecord,
} from "@role-manager/db";
import {
  PresenceChangedMessageSchema,
  PublicBoardEventSchema,
} from "@role-manager/protocol";
import { DISPLAY_COOKIE } from "./app";
import { setRegistrationMode } from "./instance-settings";
import { ORIGIN, createTestApp, type TestApp } from "./test-helpers";

/*
 * Leak fuzz (F4-14). Each sequence is a fresh room where the game master does a random run
 * of 4 to 12 actions while a player (with a second tab that comes and goes), a screen and
 * an outsider listen. Every raw frame they receive is checked: it parses with its
 * audience's schema, the screen never gets presence, the outsider gets nothing, and no
 * string that belongs to a hidden element (id, marker name or colour, unique coordinates)
 * appears before the element is first made visible. A seeded generator makes a failing
 * sequence reproducible: run it again with the seed in the failure message.
 */

const SEQUENCES = Number(process.env.FUZZ_SEQUENCES ?? 1000);
const PER_TEST = Math.min(100, SEQUENCES);
const BASE_SEED = 20_260_101;

/** Small, fast, deterministic generator. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Message = { type: string } & Record<string, unknown>;

interface Client {
  name: string;
  /** Every frame but pongs, as text. */
  raw: string[];
  /** `raw.length` at the start of each step; frames from there on belong to that step or later. */
  marks: number[];
  ws: WebSocket;
  closed: Promise<void>;
  pongs(): number;
  send(message: unknown): void;
  close(): void;
}

let t: TestApp;
let server: ReturnType<typeof Bun.serve>;
let now = Date.now();
let gm: { cookie: string; id?: string };
let ana: { cookie: string; id?: string };
let eve: { cookie: string; id?: string };

beforeAll(async () => {
  t = createTestApp(undefined, {
    clock: () => now,
    presence: { minIntervalMs: 20 },
  });
  server = Bun.serve({ port: 0, fetch: t.app.fetch, websocket });
  gm = await t.register("gm@example.com");
  await setRegistrationMode(t.handle.settings, "open");
  ana = await t.register("ana@example.com");
  eve = await t.register("eve@example.com");
});

afterAll(async () => {
  await server.stop(true);
  await t.close();
});

async function connect(
  name: string,
  path: string,
  cookie: string,
  step: number,
): Promise<Client> {
  const ws = new WebSocket(`ws://localhost:${server.port}${path}`, {
    headers: { origin: ORIGIN, cookie },
  } as never);
  const raw: string[] = [];
  let pongs = 0;
  let resolveClosed!: () => void;
  const closed = new Promise<void>((resolve) => (resolveClosed = resolve));
  ws.onclose = () => resolveClosed();
  ws.onmessage = (e) => {
    const text = String(e.data);
    if ((JSON.parse(text) as Message).type === "pong") pongs += 1;
    else raw.push(text);
  };
  await new Promise<void>((resolve, reject) => {
    ws.onopen = () => resolve();
    ws.onerror = () => reject(new Error(`${name}: connection failed`));
  });
  return {
    name,
    raw,
    marks: Array.from({ length: step + 1 }, () => 0),
    ws,
    closed,
    pongs: () => pongs,
    send(message) {
      now += 40;
      ws.send(JSON.stringify(message));
    },
    close: () => ws.close(),
  };
}

async function until(ok: () => boolean, what: string, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (ok()) return;
    await Bun.sleep(1);
  }
  throw new Error(`timed out waiting for ${what}`);
}

async function ping(client: Client) {
  const expected = client.pongs() + 1;
  client.send({ type: "ping" });
  await until(() => client.pongs() >= expected, `${client.name} pong`);
}

/** Every frame the server sent so far to these clients has arrived. */
async function settle(clients: Client[]) {
  let previous = -1;
  for (let round = 0; round < 8; round++) {
    await Promise.all(clients.map(ping));
    const total = clients.reduce((sum, c) => sum + c.raw.length, 0);
    if (total === previous && round >= 1) return;
    previous = total;
  }
}

// ---------------------------------------------------------------------------
// What is hidden, by string
// ---------------------------------------------------------------------------

/**
 * For each string that must not leak, the step at which an element that carries it first
 * became visible (`Infinity` while none has). From the start of that step on the string
 * may legitimately appear.
 */
type Secrets = Map<string, number>;

function nonIntegers(value: unknown, out: number[] = []): number[] {
  if (typeof value === "number") {
    if (!Number.isInteger(value)) out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) nonIntegers(item, out);
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) nonIntegers(item, out);
  }
  return out;
}

function note(secrets: Secrets, key: string, visible: boolean, step: number) {
  const known = secrets.get(key) ?? Infinity;
  secrets.set(key, visible ? Math.min(known, step) : known);
}

function observe(
  secrets: Secrets,
  step: number,
  tokens: TokenRecord[],
  drawings: DrawingRecord[],
) {
  for (const token of tokens) {
    const visible = !token.hidden;
    note(secrets, token.id, visible, step);
    if (token.name.startsWith("SECRET-"))
      note(secrets, token.name, visible, step);
    for (const n of nonIntegers([token.x, token.y]))
      note(secrets, String(n), visible, step);
  }
  for (const drawing of drawings) {
    const visible = !drawing.hidden;
    note(secrets, drawing.id, visible, step);
    if (drawing.color.startsWith("secret-"))
      note(secrets, drawing.color, visible, step);
    for (const n of nonIntegers(drawing.data))
      note(secrets, String(n), visible, step);
  }
}

/** Describes every problem in what one client received. Empty when it is clean. */
function findProblems(
  client: Client,
  audience: "player" | "display" | "outsider",
  secrets: Secrets,
): string[] {
  const problems: string[] = [];
  if (audience === "outsider") {
    if (client.raw.length > 0) {
      problems.push(`${client.name} got ${client.raw.length} frames`);
    }
    return problems;
  }
  client.raw.forEach((text, index) => {
    let message: Message;
    try {
      message = JSON.parse(text) as Message;
    } catch {
      problems.push(`${client.name}#${index}: not JSON`);
      return;
    }
    if (message.type === "presence.changed") {
      if (audience === "display") {
        problems.push(`${client.name}#${index}: a screen got presence`);
      } else if (
        !PresenceChangedMessageSchema.safeParse(message).success ||
        "displays" in message
      ) {
        problems.push(`${client.name}#${index}: presence breaks its contract`);
      }
    } else if (
      message.type !== "board.empty" &&
      message.type !== "room.subscribed"
    ) {
      if (!PublicBoardEventSchema.safeParse(message).success) {
        problems.push(`${client.name}#${index}: ${message.type} is not public`);
      }
    }
    for (const [secret, firstVisible] of secrets) {
      if (!text.includes(secret)) continue;
      const from = Number.isFinite(firstVisible)
        ? (client.marks[firstVisible] ?? Infinity)
        : Infinity;
      if (index < from) {
        problems.push(
          `${client.name}#${index}: ${message.type} leaks "${secret}" -> ${text.slice(0, 200)}`,
        );
      }
    }
  });
  return problems;
}

// ---------------------------------------------------------------------------
// One sequence
// ---------------------------------------------------------------------------

let uniqueCounter = 0;
/** A coordinate no visible element ever has: it has decimals, visible ones are whole. */
const unique = () => 100_000 + ++uniqueCounter + 0.123;

interface Stats {
  frames: { player: number; display: number; outsider: number };
  hiddenKept: number;
  presenceFrames: number;
  actions: number;
}

async function runSequence(seed: number, stats: Stats) {
  const random = mulberry32(seed);
  const int = (min: number, max: number) =>
    min + Math.floor(random() * (max - min + 1));
  const pick = <T>(items: T[]): T => items[int(0, items.length - 1)]!;
  const chance = (p: number) => random() < p;
  let requests = 0;
  let markers = 0;

  const created = await t.call(gm.cookie, "POST", "/api/rooms", {
    name: `Mesa ${seed}`,
    systemId: "dnd5e",
  });
  const roomId = ((await created.json()) as { id: string }).id;
  await t.handle.rooms.addMember(roomId, ana.id!, "player");
  const first = await t.handle.scenes.create(roomId, { name: "Cripta" });
  await t.handle.scenes.show(roomId, first.id);
  const credential = randomToken();
  await t.handle.displays.create({
    roomId,
    label: "TV",
    credentialHash: hashToken(credential),
  });

  const secrets: Secrets = new Map();
  let step = 0;
  const open: Client[] = [];
  const track = (client: Client) => {
    open.push(client);
    return client;
  };
  const subscribe = async (client: Client) => {
    client.send({ type: "room.subscribe", roomId });
    await until(
      () =>
        client.raw.some((m) => m.includes('"room.subscribed"')) &&
        client.raw.some(
          (m) => m.includes('"scene.snapshot"') || m.includes('"board.empty"'),
        ),
      `${client.name} board`,
    );
  };

  try {
    const master = track(await connect("gm", "/ws", gm.cookie, 0));
    const player = track(await connect("player", "/ws", ana.cookie, 0));
    const tv = track(
      await connect(
        "display",
        "/ws/display",
        `${DISPLAY_COOKIE}=${credential}`,
        0,
      ),
    );
    const outsider = track(await connect("outsider", "/ws", eve.cookie, 0));
    outsider.send({ type: "room.subscribe", roomId });
    await subscribe(master);
    await subscribe(player);
    await until(
      () => tv.raw.some((m) => m.includes('"scene.snapshot"')),
      "the screen board",
    );
    let tab: Client | undefined;
    const everyone: Client[] = [player, tv, outsider];
    const listeners = () => (tab ? [...everyone, tab] : everyone);

    const gmFrom = (mark: number, ok: (m: Message) => boolean) => {
      for (let i = mark; i < master.raw.length; i++) {
        const m = JSON.parse(master.raw[i]!) as Message;
        if (ok(m)) return true;
      }
      return false;
    };

    /** Sends an intent as the game master and waits for the answer to it. */
    async function send(
      intent: Record<string, unknown>,
      sceneId: string | null,
      done?: (m: Message) => boolean,
    ) {
      const requestId = `r${++requests}`;
      const body: Record<string, unknown> = { roomId, requestId, ...intent };
      if (sceneId !== null) {
        body.sceneId = sceneId;
        if (intent.expectedRevision === undefined) {
          const scene = await t.handle.scenes.get(sceneId);
          if (scene) body.expectedRevision = scene.revision;
        }
      }
      const mark = master.raw.length;
      master.send(body);
      await until(
        () =>
          gmFrom(
            mark,
            (m) =>
              ((m.type === "board.accepted" || m.type === "board.rejected") &&
                m.requestId === requestId) ||
              (done?.(m) ?? false),
          ),
        `the answer to ${JSON.stringify(body)} (seed ${seed}); got ${master.raw.slice(mark).join(" | ")}`,
      );
    }

    const world = async () => {
      const scenes = await t.handle.scenes.listByRoom(roomId);
      const out = [];
      for (const scene of scenes) {
        out.push({
          scene,
          tokens: await t.handle.scenes.listTokens(scene.id),
          drawings: await t.handle.scenes.listDrawings(scene.id),
        });
      }
      return out;
    };
    const look = async () => {
      for (const entry of await world())
        observe(secrets, step, entry.tokens, entry.drawings);
    };

    /** A way to take back the last action, like the editor's undo. */
    let undo: (() => Promise<void>) | undefined;

    const actions: Record<string, () => Promise<void>> = {
      async "scene.create"() {
        await send(
          { type: "scene.create", name: `Escena ${int(1, 99)}` },
          null,
        );
        const scenes = await t.handle.scenes.listByRoom(roomId);
        const made = scenes.at(-1)!;
        undo = () =>
          send(
            { type: "scene.remove" },
            made.id,
            (m) => m.type === "scene.removed",
          );
      },
      async "scene.create with places"() {
        const n = ++markers;
        const name = `SECRET-PLACE-${seed}-${n}`;
        // Nobody but the game master ever hears of a place, shown or not.
        note(secrets, name, false, step);
        await send(
          {
            type: "scene.create",
            name: `Reino ${n}`,
            places: [
              {
                id: 0,
                kind: "cave",
                name,
                x: 10,
                y: 10,
                seed: 1,
                coast: false,
                river: false,
              },
            ],
          },
          null,
        );
        const made = (await t.handle.scenes.listByRoom(roomId)).at(-1)!;
        if (made.places && chance(0.5)) {
          await send(
            {
              type: "scene.create",
              name: `Cueva ${n}`,
              parent: { sceneId: made.id, placeId: 0 },
            },
            null,
          );
        }
        undo = undefined;
      },
      async "scene.duplicate"() {
        const w = pick(await world());
        await send({ type: "scene.duplicate" }, w.scene.id);
        undo = undefined;
      },
      async "scene.reorder"() {
        const ids = (await t.handle.scenes.listByRoom(roomId)).map((s) => s.id);
        for (let i = ids.length - 1; i > 0; i--) {
          const j = int(0, i);
          [ids[i], ids[j]] = [ids[j]!, ids[i]!];
        }
        await send(
          { type: "scene.reorder", sceneIds: ids },
          null,
          (m) => m.type === "scene.reordered",
        );
        undo = undefined;
      },
      async "scene.show"() {
        const w = pick(await world());
        const target = chance(0.15) ? null : w.scene.id;
        await send(
          { type: "scene.show", sceneId: target },
          null,
          (m) => m.type === "scene.shown",
        );
        undo = undefined;
      },
      async "scene.remove"() {
        const w = pick(await world());
        await send(
          { type: "scene.remove" },
          w.scene.id,
          (m) => m.type === "scene.removed",
        );
        undo = undefined;
      },
      async "token.add"() {
        const w = pick(await world());
        const secret = chance(0.55);
        const n = ++markers;
        await send(
          {
            type: "token.add",
            x: secret ? unique() : int(0, 40),
            y: secret ? unique() : int(0, 40),
            width: 1,
            height: 1,
            name: secret ? `SECRET-${seed}-${n}` : `Visible ${n}`,
            color: "#0f0",
            hidden: secret,
          },
          w.scene.id,
        );
        const tokens = await t.handle.scenes.listTokens(w.scene.id);
        const made = tokens.at(-1);
        if (made)
          undo = () =>
            send({ type: "token.remove", tokenId: made.id }, w.scene.id);
      },
      async "token.move"() {
        const w = pick(await world());
        if (w.tokens.length === 0) return actions["token.add"]!();
        const token = pick(w.tokens);
        await send(
          {
            type: "token.move",
            tokenId: token.id,
            x: token.hidden ? unique() : int(0, 40),
            y: token.hidden ? unique() : int(0, 40),
          },
          w.scene.id,
        );
        undo = () =>
          send(
            { type: "token.move", tokenId: token.id, x: token.x, y: token.y },
            w.scene.id,
          );
      },
      async "token.update"() {
        const w = pick(await world());
        if (w.tokens.length === 0) return actions["token.add"]!();
        const token = pick(w.tokens);
        await send(
          { type: "token.update", tokenId: token.id, hidden: !token.hidden },
          w.scene.id,
        );
        undo = () =>
          send(
            { type: "token.update", tokenId: token.id, hidden: token.hidden },
            w.scene.id,
          );
      },
      async "token.remove"() {
        const w = pick(await world());
        if (w.tokens.length === 0) return actions["token.add"]!();
        await send(
          { type: "token.remove", tokenId: pick(w.tokens).id },
          w.scene.id,
        );
        undo = undefined;
      },
      async "drawing.add"() {
        const w = pick(await world());
        const secret = chance(0.55);
        const n = ++markers;
        const c = () => (secret ? unique() : int(0, 40));
        const kind = pick(["stroke", "line", "arrow", "rectangle", "circle"]);
        const data =
          kind === "stroke"
            ? {
                kind,
                points: Array.from({ length: int(2, 6) }, () => [c(), c()]),
              }
            : kind === "line" || kind === "arrow"
              ? { kind, from: [c(), c()], to: [c(), c()] }
              : kind === "rectangle"
                ? { kind, x: c(), y: c(), width: int(1, 9), height: int(1, 9) }
                : { kind, x: c(), y: c(), radius: int(1, 9) };
        await send(
          {
            type: "drawing.add",
            data,
            color: secret ? `secret-${seed}-${n}` : "#fff",
            thickness: 2,
            hidden: secret,
          },
          w.scene.id,
        );
        const drawings = await t.handle.scenes.listDrawings(w.scene.id);
        const made = drawings.at(-1);
        if (made)
          undo = () =>
            send({ type: "drawing.remove", drawingId: made.id }, w.scene.id);
      },
      async "drawing.remove"() {
        const w = pick(await world());
        if (w.drawings.length === 0) return actions["drawing.add"]!();
        await send(
          { type: "drawing.remove", drawingId: pick(w.drawings).id },
          w.scene.id,
        );
        undo = undefined;
      },
      async undo() {
        const run = undo;
        undo = undefined;
        if (run) await run();
      },
      async "display.view"() {
        const w = pick(await world());
        const rect = chance(0.3)
          ? null
          : {
              x: int(0, 20),
              y: int(0, 20),
              width: int(8, 40),
              height: int(8, 40),
            };
        await send({ type: "display.view", rect }, w.scene.id);
        undo = undefined;
      },
      async presence() {
        if (tab) {
          tab.close();
          await tab.closed;
          tab = undefined;
        } else {
          tab = track(await connect("player-tab", "/ws", ana.cookie, step));
          await subscribe(tab);
        }
      },
    };
    const names = Object.keys(actions);

    // The room starts with something on the table, hidden and not.
    await look();
    const length = int(4, 12);
    // Step 0 is the setup above; each action is one step after it.
    for (let i = 0; i < length; i++) {
      step += 1;
      for (const client of [master, ...listeners()]) {
        while (client.marks.length <= step)
          client.marks.push(client.raw.length);
      }
      // Always show something early so the audiences have a board to leak from.
      let name = i === 0 ? "token.add" : pick(names);
      // With no scene left there is nothing to act on but a new one.
      if (
        (await t.handle.scenes.listByRoom(roomId)).length === 0 &&
        !["scene.create", "presence", "undo"].includes(name)
      ) {
        name = "scene.create";
      }
      await actions[name]!();
      stats.actions += 1;
      await settle([
        master,
        ...listeners().filter((c) => c.ws.readyState === 1),
      ]);
      await look();
    }
    // Pending presence broadcasts are throttled to 20 ms.
    await Bun.sleep(60);
    await settle([master, ...listeners().filter((c) => c.ws.readyState === 1)]);

    const problems = [
      ...findProblems(player, "player", secrets),
      ...(tab ? findProblems(tab, "player", secrets) : []),
      ...findProblems(tv, "display", secrets),
      ...findProblems(outsider, "outsider", secrets),
    ];
    if (problems.length > 0) {
      throw new Error(
        `leak in sequence seed ${seed}:\n${problems.slice(0, 5).join("\n")}`,
      );
    }
    stats.frames.player += player.raw.length + (tab?.raw.length ?? 0);
    stats.frames.display += tv.raw.length;
    stats.frames.outsider += outsider.raw.length;
    stats.presenceFrames += [player, tab]
      .filter((c): c is Client => !!c)
      .reduce(
        (sum, c) =>
          sum + c.raw.filter((m) => m.includes("presence.changed")).length,
        0,
      );
    stats.hiddenKept += [...secrets.values()].filter(
      (v) => v === Infinity,
    ).length;
  } finally {
    for (const client of open) client.close();
    await Promise.all(open.map((c) => c.closed));
  }
}

const stats: Stats = {
  frames: { player: 0, display: 0, outsider: 0 },
  hiddenKept: 0,
  presenceFrames: 0,
  actions: 0,
};

describe("leak fuzz: what the game master hides never reaches the table", () => {
  for (let batch = 0; batch < SEQUENCES / PER_TEST; batch++) {
    test(`sequences ${batch * PER_TEST + 1} to ${(batch + 1) * PER_TEST}`, async () => {
      for (let i = 0; i < PER_TEST; i++) {
        await runSequence(BASE_SEED + batch * PER_TEST + i, stats);
      }
    }, 300_000);
  }

  test("the checks were not vacuous", () => {
    console.info(
      `leak fuzz: ${SEQUENCES} sequences, ${stats.actions} GM actions, frames checked: ` +
        `player ${stats.frames.player}, display ${stats.frames.display}, ` +
        `outsider ${stats.frames.outsider}; presence frames ${stats.presenceFrames}; ` +
        `never-visible secret strings ${stats.hiddenKept}`,
    );
    expect(stats.frames.player).toBeGreaterThan(SEQUENCES * 3);
    expect(stats.frames.display).toBeGreaterThan(SEQUENCES);
    expect(stats.presenceFrames).toBeGreaterThan(SEQUENCES);
    // Plenty of hidden things stayed hidden to the end, so there was something to leak.
    expect(stats.hiddenKept).toBeGreaterThan(SEQUENCES);
    expect(stats.frames.outsider).toBe(0);
  });

  test("the checker does find a leak when there is one", () => {
    const secrets: Secrets = new Map([
      ["SECRET-1-1", Infinity],
      ["tok_hidden", 3],
    ]);
    const fake = (raw: string[], marks: number[] = []) =>
      ({ name: "fake", raw, marks }) as unknown as Client;
    const leaky = JSON.stringify({
      type: "token.created",
      roomId: "r",
      sceneId: "s",
      seq: 1,
      token: {
        id: "t1",
        x: 1,
        y: 1,
        width: 1,
        height: 1,
        name: "SECRET-1-1",
        color: "#0f0",
        assetId: null,
      },
    });
    expect(findProblems(fake([leaky]), "player", secrets)).not.toEqual([]);
    expect(
      findProblems(
        fake([
          JSON.stringify({ type: "presence.changed", roomId: "r", people: [] }),
        ]),
        "display",
        secrets,
      ),
    ).not.toEqual([]);
    expect(findProblems(fake([leaky]), "outsider", secrets)).not.toEqual([]);
    // Allowed once the element became visible (frame 1 is at or after the mark).
    const late = JSON.stringify({
      type: "token.removed",
      roomId: "r",
      sceneId: "s",
      seq: 2,
      tokenId: "tok_hidden",
    });
    expect(findProblems(fake([late], [0, 0, 0, 0]), "player", secrets)).toEqual(
      [],
    );
    expect(
      findProblems(fake([late], [0, 0, 0, 5]), "player", secrets),
    ).not.toEqual([]);
  });
});
