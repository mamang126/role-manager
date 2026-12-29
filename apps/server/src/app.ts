import { upgradeWebSocket } from "@hono/bun";
import type { SettingsRepository } from "@role-manager/db";
import { parseIncomingMessage, type PongMessage } from "@role-manager/protocol";
import { Hono, type MiddlewareHandler } from "hono";
import { isAbsolute, join, relative, resolve } from "node:path";
import type { Auth } from "./auth";
import type { ServerConfig } from "./config";

export interface AppDeps {
  /** Repository from `packages/db`. The server never touches Drizzle directly. */
  settings: SettingsRepository;
  auth: Auth;
  config: Pick<ServerConfig, "publicUrl" | "webDistDir">;
}

const pong: PongMessage = { type: "pong" };

/**
 * Builds the Hono app without starting anything, so tests can call it with `app.request()`.
 * For WebSockets the server must be started with `Bun.serve({ fetch: app.fetch, websocket })`.
 *
 * WebSocket policy: valid `ping` gets `pong`; anything else (invalid JSON, unknown or
 * invalid message, binary frames, `pong`) is silently ignored. The protocol has no error
 * message yet, and ignoring avoids amplifying noise from misbehaving clients.
 */
export function createApp({ settings, auth, config }: AppDeps) {
  const app = new Hono();
  const allowedOrigin = new URL(config.publicUrl).origin;
  const webRoot = resolve(config.webDistDir);

  app.get("/api/health", async (c) => {
    try {
      await settings.get("health-check");
      return c.json({ status: "ok", database: "ok" });
    } catch {
      return c.json({ status: "error", database: "error" }, 503);
    }
  });

  // Better Auth: sign-up, sign-in, sign-out, session. Before the /api 404.
  app.all("/api/auth/*", (c) => auth.handler(c.req.raw));

  const checkOrigin: MiddlewareHandler = async (c, next) => {
    // Missing or foreign Origin: reject before upgrading.
    if (c.req.header("origin") !== allowedOrigin) {
      return c.json({ error: "forbidden_origin" }, 403);
    }
    await next();
  };

  const handlers = () =>
    upgradeWebSocket(() => ({
      onMessage(event, ws) {
        if (typeof event.data !== "string") return;
        const parsed = parseIncomingMessage(event.data);
        if (parsed.ok && parsed.message.type === "ping") {
          ws.send(JSON.stringify(pong));
        }
      },
    }));

  // Public socket for the home page status: same origin check, no session, only answers ping.
  app.get("/ws/public", checkOrigin, handlers());

  // Game socket: the session cookie identifies the user; no session, no upgrade.
  app.get(
    "/ws",
    checkOrigin,
    async (c, next) => {
      const session = await auth.api.getSession({ headers: c.req.raw.headers });
      if (!session) return c.json({ error: "unauthorized" }, 401);
      await next();
    },
    handlers(),
  );

  // Any other /api path (any method) is a JSON 404, never the SPA.
  app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));
  app.all("/api", (c) => c.json({ error: "not_found" }, 404));

  app.on(["GET", "HEAD"], "*", async (c) => {
    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(c.req.url).pathname);
    } catch {
      return c.text("Bad request", 400);
    }
    if (pathname.includes("\0")) return c.text("Bad request", 400);

    const target = resolve(join(webRoot, pathname));
    const rel = relative(webRoot, target);
    if (rel.startsWith("..") || isAbsolute(rel)) {
      return c.text("Forbidden", 403);
    }

    if (rel !== "") {
      const file = Bun.file(target);
      if (await file.exists()) {
        return new Response(file);
      }
    }
    const index = Bun.file(join(webRoot, "index.html"));
    if (await index.exists()) {
      return new Response(index, {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
    return c.text("Web not built", 404);
  });

  return app;
}

export type App = ReturnType<typeof createApp>;
