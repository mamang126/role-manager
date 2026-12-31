import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { websocket } from "@hono/bun";
import { openDatabaseHandle, type SettingsRepository } from "@role-manager/db";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "./app";
import { createAuth } from "./auth";
import { loadConfig } from "./config";

const PUBLIC_URL = "http://localhost:3000";
let tmp: string;
let webDir: string;
let settings: SettingsRepository;
let app: ReturnType<typeof createApp>;

beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), "rm-server-"));
  webDir = join(tmp, "dist");
  mkdirSync(join(webDir, "assets"), { recursive: true });
  writeFileSync(join(webDir, "index.html"), "<html>spa</html>");
  writeFileSync(join(webDir, "assets", "app.js"), "console.log(1)");
  writeFileSync(join(tmp, "secret.txt"), "top secret");
  const handle = openDatabaseHandle(":memory:");
  settings = handle.settings;
  const config = {
    publicUrl: PUBLIC_URL,
    webDistDir: webDir,
    betterAuthSecret: "x".repeat(32),
  };
  app = createApp({
    ...handle,
    auth: createAuth(config, handle.auth, handle.users),
    config,
  });
});

afterAll(async () => {
  await settings.close();
  rmSync(tmp, { recursive: true, force: true });
});

describe("health", () => {
  test("ok when the database works", async () => {
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", database: "ok" });
  });

  test("503 when the database fails", async () => {
    const handle = openDatabaseHandle(":memory:");
    const broken = handle.settings;
    await broken.close();
    const config = {
      publicUrl: PUBLIC_URL,
      webDistDir: webDir,
      betterAuthSecret: "x".repeat(32),
    };
    const brokenApp = createApp({
      ...handle,
      settings: broken,
      auth: createAuth(config, handle.auth, handle.users),
      config,
    });
    const res = await brokenApp.request("/api/health");
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ database: "error" });
  });
});

describe("static web and SPA", () => {
  test("serves index.html at the root", async () => {
    const res = await app.request("/");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("<html>spa</html>");
  });

  test("html is served with anti-framing headers, other files and the API are not", async () => {
    for (const path of ["/", "/rooms/42"]) {
      const res = await app.request(path);
      expect(res.headers.get("content-security-policy")).toBe(
        "frame-ancestors 'none'",
      );
      expect(res.headers.get("x-frame-options")).toBe("DENY");
    }
    const js = await app.request("/assets/app.js");
    expect(js.headers.get("x-frame-options")).toBeNull();
    const api = await app.request("/api/nope");
    expect(api.headers.get("x-frame-options")).toBeNull();
  });

  test("serves existing assets", async () => {
    const res = await app.request("/assets/app.js");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("console.log(1)");
  });

  test("unknown route returns the SPA", async () => {
    const res = await app.request("/rooms/42");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("<html>spa</html>");
  });

  test("unknown /api route returns a JSON 404", async () => {
    for (const path of ["/api/nope", "/api"]) {
      const res = await app.request(path);
      expect(res.status).toBe(404);
      expect(res.headers.get("content-type")).toContain("application/json");
      expect(await res.json()).toEqual({ error: "not_found" });
    }
    const post = await app.request("/api/nope", { method: "POST" });
    expect(post.status).toBe(404);
  });

  test("rejects path traversal", async () => {
    for (const path of [
      "/..%2fsecret.txt",
      "/%2e%2e%2fsecret.txt",
      "/assets/..%2f..%2fsecret.txt",
      "/%2e%2e%5csecret.txt",
      "/%00",
    ]) {
      const res = await app.request(path);
      expect([400, 403]).toContain(res.status);
      expect(await res.text()).not.toContain("top secret");
    }
    const plain = await app.request("/../secret.txt");
    expect(await plain.text()).not.toContain("top secret");
  });
});

describe("/ws origin check", () => {
  test("rejects a request without Origin", async () => {
    const res = await app.request("/ws", {
      headers: { upgrade: "websocket" },
    });
    expect(res.status).toBe(403);
  });

  test("rejects a foreign Origin", async () => {
    const res = await app.request("/ws", {
      headers: { upgrade: "websocket", origin: "https://evil.example" },
    });
    expect(res.status).toBe(403);
  });

  test("accepts the page's own LAN host on /ws/public, rejects a foreign origin there", async () => {
    const own = await app.request("/ws/public", {
      headers: {
        upgrade: "websocket",
        origin: "http://192.168.1.52:5173",
        host: "192.168.1.52:5173",
      },
    });
    expect(own.status).not.toBe(403);

    const foreign = await app.request("/ws/public", {
      headers: {
        upgrade: "websocket",
        origin: "https://evil.example",
        host: "192.168.1.52:5173",
      },
    });
    expect(foreign.status).toBe(403);
  });
});

describe("real WebSocket (/ws/public)", () => {
  let server: ReturnType<typeof Bun.serve>;

  beforeAll(() => {
    server = Bun.serve({ port: 0, fetch: app.fetch, websocket });
  });
  afterAll(async () => {
    await server.stop(true);
  });

  function connect(origin?: string): Promise<WebSocket> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(
        `ws://localhost:${server.port}/ws/public`,
        origin === undefined ? undefined : ({ headers: { origin } } as never),
      );
      ws.onopen = () => resolve(ws);
      ws.onerror = () => reject(new Error("connection failed"));
    });
  }

  function nextMessage(ws: WebSocket): Promise<string> {
    return new Promise((resolve) => {
      ws.onmessage = (e) => resolve(String(e.data));
    });
  }

  test("ping gets pong", async () => {
    const ws = await connect(PUBLIC_URL);
    const reply = nextMessage(ws);
    ws.send(JSON.stringify({ type: "ping" }));
    expect(JSON.parse(await reply)).toEqual({ type: "pong" });
    ws.close();
  });

  test("invalid messages are ignored and the socket keeps working", async () => {
    const ws = await connect(PUBLIC_URL);
    ws.send("not json");
    ws.send(JSON.stringify({ type: "nope" }));
    const reply = nextMessage(ws);
    ws.send(JSON.stringify({ type: "ping" }));
    expect(JSON.parse(await reply)).toEqual({ type: "pong" });
    ws.close();
  });

  test("a foreign origin cannot connect", async () => {
    await expect(connect("https://evil.example")).rejects.toThrow();
  });
});

describe("loadConfig", () => {
  const valid = {
    DATABASE_PATH: "./x.db",
    PUBLIC_URL: "http://localhost:3000",
    BETTER_AUTH_SECRET: "x".repeat(32),
  };

  test("applies the PORT default", () => {
    expect(loadConfig(valid).port).toBe(3000);
  });

  test("fails with missing or weak values", () => {
    expect(() => loadConfig({})).toThrow();
    expect(() =>
      loadConfig({ ...valid, BETTER_AUTH_SECRET: "short" }),
    ).toThrow();
    expect(() => loadConfig({ ...valid, PUBLIC_URL: "nope" })).toThrow();
  });

  test("refuses the example secret and accepts a generated one", () => {
    const example = "change-me-change-me-change-me-change-me";
    expect(() => loadConfig({ ...valid, BETTER_AUTH_SECRET: example })).toThrow(
      /example value.*Generate/s,
    );
    expect(() =>
      loadConfig({ ...valid, BETTER_AUTH_SECRET: example.toUpperCase() }),
    ).toThrow();
    const random = "k9Vq2mXz7Lp4Rt8Yw3Nb6Hc1Jd5Fs0GaE2uTiOyZ";
    expect(random.length).toBe(40);
    expect(
      loadConfig({ ...valid, BETTER_AUTH_SECRET: random }).betterAuthSecret,
    ).toBe(random);
  });
});
