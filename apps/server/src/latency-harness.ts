import { websocket } from "@hono/bun";
import { hashToken, randomToken } from "@role-manager/db";
import { MAX_MESSAGES_PER_SECOND } from "@role-manager/protocol";
import { DISPLAY_COOKIE } from "./app";
import { setRegistrationMode } from "./instance-settings";
import { ORIGIN, createTestApp } from "./test-helpers";

/*
 * Shared by `latency.bench.ts` and `latency.test.ts` (F4-14): a real server on a free
 * port, a game master, a player and a screen on real WebSockets, and the time from the
 * game master sending `token.move` to each of the others receiving the matching
 * `token.updated`. Localhost only: it says nothing about a real network.
 */

export interface LatencyResult {
  moves: number;
  player: number[];
  display: number[];
}

export interface Summary {
  count: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
}

export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return NaN;
  const index = Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1);
  return sorted[Math.max(0, index)]!;
}

export function summarize(samples: number[]): Summary {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    count: sorted.length,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99),
    max: sorted.at(-1) ?? NaN,
  };
}

type Message = { type: string } & Record<string, unknown>;

/** Pause between moves, so the sender stays under the server's message limit. */
const GAP_MS = Math.ceil(1000 / (MAX_MESSAGES_PER_SECOND * 0.8));

export async function measureMoves(moves: number): Promise<LatencyResult> {
  const t = createTestApp();
  const server = Bun.serve({ port: 0, fetch: t.app.fetch, websocket });
  const sockets: WebSocket[] = [];
  try {
    const gm = await t.register("gm@example.com");
    await setRegistrationMode(t.handle.settings, "open");
    const ana = await t.register("ana@example.com");
    const room = await t.call(gm.cookie, "POST", "/api/rooms", {
      name: "Mesa",
      systemId: "dnd5e",
    });
    const roomId = ((await room.json()) as { id: string }).id;
    await t.handle.rooms.addMember(roomId, ana.id!, "player");
    const scene = await t.handle.scenes.create(roomId, { name: "Cripta" });
    await t.handle.scenes.show(roomId, scene.id);
    const credential = randomToken();
    await t.handle.displays.create({
      roomId,
      label: "TV",
      credentialHash: hashToken(credential),
    });

    const open = (path: string, cookie: string) =>
      new Promise<{
        ws: WebSocket;
        onMessage: (fn: (m: Message, at: number) => void) => void;
      }>((resolve, reject) => {
        const ws = new WebSocket(`ws://localhost:${server.port}${path}`, {
          headers: { origin: ORIGIN, cookie },
        } as never);
        sockets.push(ws);
        const listeners: ((m: Message, at: number) => void)[] = [];
        ws.onmessage = (e) => {
          const at = performance.now();
          const message = JSON.parse(String(e.data)) as Message;
          for (const fn of listeners) fn(message, at);
        };
        ws.onopen = () =>
          resolve({ ws, onMessage: (fn) => listeners.push(fn) });
        ws.onerror = () => reject(new Error("connection failed"));
      });

    const master = await open("/ws", gm.cookie);
    const player = await open("/ws", ana.cookie);
    const tv = await open("/ws/display", `${DISPLAY_COOKIE}=${credential}`);

    // What each one has heard: the first time each x was seen in a token update.
    let revision = 0;
    let tokenId = "";
    const seen = {
      player: new Map<number, number>(),
      display: new Map<number, number>(),
    };
    let ready = 0;
    const note = (name: "player" | "display") => (m: Message, at: number) => {
      if (m.type === "scene.snapshot") ready += 1;
      if (m.type === "token.updated") {
        const x = (m.token as { x: number }).x;
        if (!seen[name].has(x)) seen[name].set(x, at);
      }
    };
    player.onMessage(note("player"));
    tv.onMessage(note("display"));
    master.onMessage((m) => {
      if (m.type === "scene.snapshot") ready += 1;
      if (m.type === "board.accepted") revision = m.revision as number;
      if (m.type === "token.created") {
        tokenId = (m.token as { id: string }).id;
      }
    });
    master.ws.send(JSON.stringify({ type: "room.subscribe", roomId }));
    player.ws.send(JSON.stringify({ type: "room.subscribe", roomId }));
    const wait = async (ok: () => boolean, what: string, ms = 5000) => {
      const end = performance.now() + ms;
      while (performance.now() < end) {
        if (ok()) return;
        await Bun.sleep(1);
      }
      throw new Error(`timed out waiting for ${what}`);
    };
    await wait(() => ready >= 3, "every socket to get the board");

    master.ws.send(
      JSON.stringify({
        type: "token.add",
        roomId,
        sceneId: scene.id,
        requestId: "add",
        expectedRevision: (await t.handle.scenes.get(scene.id))!.revision,
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        name: "Goblin",
        color: "#0f0",
      }),
    );
    await wait(() => tokenId !== "" && revision > 0, "the token");

    const player_: number[] = [];
    const display_: number[] = [];
    for (let i = 1; i <= moves; i++) {
      const x = i; // unique per move, so the update can be matched
      const sentAt = performance.now();
      master.ws.send(
        JSON.stringify({
          type: "token.move",
          roomId,
          sceneId: scene.id,
          requestId: `m${i}`,
          expectedRevision: revision,
          tokenId,
          x,
          y: 5,
        }),
      );
      await wait(
        () => seen.player.has(x) && seen.display.has(x) && revision >= i,
        `move ${i}`,
      );
      player_.push(seen.player.get(x)! - sentAt);
      display_.push(seen.display.get(x)! - sentAt);
      await Bun.sleep(GAP_MS);
    }
    return { moves, player: player_, display: display_ };
  } finally {
    for (const ws of sockets) ws.close();
    await server.stop(true);
    await t.close();
  }
}
