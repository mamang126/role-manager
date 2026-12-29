import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { websocket } from "@hono/bun";
import { openDatabaseHandle } from "@role-manager/db";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app";
import { createAuth } from "./auth";
import { loadConfig } from "./config";

const webAppDir = fileURLToPath(new URL("../../web", import.meta.url));
let server: ReturnType<typeof Bun.serve>;
let origin: string;
let settings: ReturnType<typeof openDatabaseHandle>["settings"];

beforeAll(async () => {
  // The compiled web is served by the server itself (no Vite).
  if (!existsSync(join(webAppDir, "dist", "index.html"))) {
    const build = Bun.spawn(["bun", "run", "build"], {
      cwd: webAppDir,
      stdout: "ignore",
      stderr: "inherit",
    });
    expect(await build.exited).toBe(0);
  }
  // Port 0 gives a free port; PUBLIC_URL must carry it, so start, then rebuild config.
  const probe = Bun.serve({ port: 0, fetch: () => new Response("") });
  const port = probe.port;
  await probe.stop(true);
  origin = `http://localhost:${port}`;
  const config = loadConfig({
    DATABASE_PATH: ":memory:",
    PUBLIC_URL: origin,
    BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-123",
  });
  const handle = openDatabaseHandle(":memory:");
  settings = handle.settings;
  const app = createApp({
    ...handle,
    auth: createAuth(config, handle.auth, handle.users),
    config,
  });
  server = Bun.serve({ port, fetch: app.fetch, websocket });
});

afterAll(async () => {
  await server.stop(true);
  await settings.close();
});

function open(path: string, headers: Record<string, string>) {
  return new Promise<WebSocket>((resolve, reject) => {
    const ws = new WebSocket(`ws://localhost:${server.port}${path}`, {
      headers,
    } as never);
    ws.onopen = () => resolve(ws);
    ws.onerror = () => reject(new Error("connection failed"));
  });
}

describe("auth with the compiled web", () => {
  test("serves the compiled web", async () => {
    const res = await fetch(`${origin}/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('id="root"');
  });

  test("sign up, authenticated WebSocket gets pong, anonymous is rejected", async () => {
    const signUp = await fetch(`${origin}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({
        name: "Ana",
        email: "ana@example.com",
        password: "correct-horse-battery",
      }),
    });
    expect(signUp.status).toBe(200);
    const cookie = signUp.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    expect(cookie).toContain("better-auth.session_token");

    const ws = await open("/ws", { origin, cookie });
    const reply = new Promise<string>((resolve) => {
      ws.onmessage = (e) => resolve(String(e.data));
    });
    ws.send(JSON.stringify({ type: "ping" }));
    expect(JSON.parse(await reply)).toEqual({ type: "pong" });
    ws.close();

    await expect(open("/ws", { origin })).rejects.toThrow();
    await expect(
      open("/ws", { origin, cookie: "better-auth.session_token=forged" }),
    ).rejects.toThrow();
  });

  test("sign in with the password works and a wrong one fails", async () => {
    const ok = await fetch(`${origin}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({
        email: "ana@example.com",
        password: "correct-horse-battery",
      }),
    });
    expect(ok.status).toBe(200);
    const bad = await fetch(`${origin}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({
        email: "ana@example.com",
        password: "nope-nope-nope",
      }),
    });
    expect(bad.status).toBe(401);
  });
});
