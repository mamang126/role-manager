import { afterEach, describe, expect, test } from "bun:test";
import { HEALTH_PATH, fetchHealth } from "./api";
import { createReconnectingSocket, wsUrl, type SocketState } from "./socket";

describe("endpoints", () => {
  test("fetchHealth calls /api/health and maps the status", async () => {
    const calls: string[] = [];
    const ok = (async (url: string | URL | Request) => {
      calls.push(String(url));
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
    const bad = (async () =>
      new Response("{}", { status: 503 })) as unknown as typeof fetch;
    const down = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;

    expect(await fetchHealth(ok)).toBe(true);
    expect(calls).toEqual(["/api/health"]);
    expect(HEALTH_PATH).toBe("/api/health");
    expect(await fetchHealth(bad)).toBe(false);
    expect(await fetchHealth(down)).toBe(false);
  });

  test("wsUrl uses the page origin and /ws/public", () => {
    expect(wsUrl({ protocol: "http:", host: "localhost:5173" })).toBe(
      "ws://localhost:5173/ws/public",
    );
    expect(wsUrl({ protocol: "https:", host: "rol.example.com" })).toBe(
      "wss://rol.example.com/ws/public",
    );
  });
});

type Server = ReturnType<typeof Bun.serve>;
const servers: Server[] = [];

function startPongServer(port: number): Server {
  const server = Bun.serve({
    port,
    fetch(req, srv) {
      if (srv.upgrade(req)) return;
      return new Response("no", { status: 400 });
    },
    websocket: {
      message(ws, message) {
        if (
          typeof message === "string" &&
          JSON.parse(message).type === "ping"
        ) {
          ws.send(JSON.stringify({ type: "pong" }));
        }
      },
    },
  });
  servers.push(server);
  return server;
}

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop(true);
});

async function waitFor(states: SocketState[], wanted: SocketState, from = 0) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if (states.slice(from).includes(wanted)) return;
    await Bun.sleep(20);
  }
  throw new Error(`timeout waiting for ${wanted}; saw ${states.join(",")}`);
}

describe("createReconnectingSocket", () => {
  test("connects after pong and reconnects when the server restarts", async () => {
    const first = startPongServer(0);
    const port = first.port!;
    const states: SocketState[] = [];
    const sock = createReconnectingSocket({
      url: `ws://localhost:${port}/ws`,
      onState: (s) => states.push(s),
      baseDelayMs: 50,
      maxDelayMs: 200,
    });
    await waitFor(states, "connected");

    await first.stop(true);
    await waitFor(states, "reconnecting", states.indexOf("connected"));

    const mark = states.length;
    startPongServer(port);
    await waitFor(states, "connected", mark);
    sock.stop();
  });

  test("gives up with failed after maxAttempts", async () => {
    const dead = startPongServer(0);
    const port = dead.port!;
    await dead.stop(true);
    const states: SocketState[] = [];
    const sock = createReconnectingSocket({
      url: `ws://localhost:${port}/ws`,
      onState: (s) => states.push(s),
      baseDelayMs: 10,
      maxDelayMs: 20,
      maxAttempts: 2,
    });
    await waitFor(states, "failed");
    sock.stop();
  });
});
