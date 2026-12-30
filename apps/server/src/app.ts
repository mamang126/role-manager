import { upgradeWebSocket } from "@hono/bun";
import type {
  CharactersRepository,
  RollsRepository,
  InvitationsRepository,
  ManualSearchRepository,
  RoomsRepository,
  SettingsRepository,
  UsersRepository,
} from "@role-manager/db";
import { parseIncomingMessage, type PongMessage } from "@role-manager/protocol";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import type { WSContext, WSEvents } from "hono/ws";
import { isAbsolute, join, relative, resolve } from "node:path";
import type { ServerWebSocket } from "bun";
import type { Auth } from "./auth";
import type { ServerConfig } from "./config";
import {
  createConnectionRegistry,
  type ConnectionRegistry,
} from "./connections";
import { currentUser, type Env } from "./http";
import { createRateLimiter, type RateLimiterOptions } from "./rate-limit";
import { createRoomHub, type HubSocket } from "./room-hub";
import { accountRoutes } from "./routes/account";
import { loadCatalog, type Catalog } from "@role-manager/system-dnd5e/content";
import { adminRoutes } from "./routes/admin";
import { characterRoutes, roomCharacterRoutes } from "./routes/characters";
import { rollRoutes, roomRollRoutes } from "./routes/rolls";
import { manualRoutes } from "./routes/manual";
import { passwordResetRoutes } from "./routes/password-reset";
import { invitationRoutes } from "./routes/invitations";
import { roomRoutes } from "./routes/rooms";
import {
  parseLabIncoming,
  type LabClockReply,
  type LabMoved,
} from "./lab/messages";
import { isLabOrigin } from "./lab/origin";

export interface AppDeps {
  /** Repository from `packages/db`. The server never touches Drizzle directly. */
  settings: SettingsRepository;
  users: UsersRepository;
  rooms: RoomsRepository;
  invitations: InvitationsRepository;
  manualSearch: ManualSearchRepository;
  characters: CharactersRepository;
  rolls: RollsRepository;
  /** The manual of the bundled game system. Defaults to the bundled content. */
  manual?: Catalog;
  auth: Auth;
  config: Pick<ServerConfig, "publicUrl" | "webDistDir"> & {
    labEnabled?: boolean;
    trustProxy?: boolean;
  };
  /** Open sockets by user. Created here unless a test needs to look inside. */
  connections?: ConnectionRegistry;
  /** Rate limit overrides (tests). Defaults per address in 15 minutes: 10 sign-in or sign-up attempts, 30 invitation attempts. */
  limits?: {
    auth?: Partial<RateLimiterOptions>;
    invitations?: Partial<RateLimiterOptions>;
  };
}

/** Better Auth endpoints the web may call directly. Sign-up and sign-in have their own routes. */
const AUTH_ENDPOINTS: ReadonlySet<string> = new Set([
  "/api/auth/sign-out",
  "/api/auth/get-session",
]);

const pong: PongMessage = { type: "pong" };
/** Bun pub/sub topic for the lab relay (F0-8). */
const LAB_TOPIC = "lab";

/**
 * Builds the Hono app without starting anything, so tests can call it with `app.request()`.
 * For WebSockets the server must be started with `Bun.serve({ fetch: app.fetch, websocket })`.
 *
 * WebSocket policy: valid `ping` gets `pong`; anything else (invalid JSON, unknown or
 * invalid message, binary frames, `pong`) is silently ignored. The protocol has no error
 * message yet, and ignoring avoids amplifying noise from misbehaving clients.
 */
export function createApp(deps: AppDeps) {
  const { settings, users, rooms, invitations, auth, config, limits } = deps;
  const app = new Hono<Env>();
  const connections = deps.connections ?? createConnectionRegistry();
  const hub = createRoomHub(deps.rooms);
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

  // A browser always sends `Origin` on a cross-site POST: refuse any other web. Requests
  // without it (curl, tests) cannot ride on a victim's cookie.
  app.use("/api/*", async (c, next) => {
    const origin = c.req.header("origin");
    const safe = ["GET", "HEAD", "OPTIONS"].includes(c.req.method);
    if (!safe && origin !== undefined && origin !== allowedOrigin) {
      return c.json({ error: "forbidden_origin" }, 403);
    }
    await next();
  });

  const trustProxy = config.trustProxy ?? false;
  const authLimiter = createRateLimiter({
    max: 10,
    windowMs: 15 * 60_000,
    ...limits?.auth,
  });
  app.route(
    "/",
    accountRoutes({
      auth,
      users,
      settings,
      invitations,
      publicUrl: allowedOrigin,
      trustProxy,
      authLimiter,
    }),
  );

  const roomsDeps = {
    auth,
    users,
    rooms,
    invitations,
    publicUrl: allowedOrigin,
    trustProxy,
    invitationLimiter: createRateLimiter({
      max: 30,
      windowMs: 15 * 60_000,
      ...limits?.invitations,
    }),
  };
  const catalog = deps.manual ?? loadCatalog();
  const charactersDeps = {
    auth,
    users,
    rooms,
    characters: deps.characters,
    hub,
    catalog,
  };
  app.route("/api/characters", characterRoutes(charactersDeps));
  app.route("/api/rooms", roomCharacterRoutes(charactersDeps));
  const rollDeps = { ...charactersDeps, rolls: deps.rolls };
  app.route("/api/rolls", rollRoutes(rollDeps));
  app.route("/api/rooms", roomRollRoutes(rollDeps));
  app.route(
    "/api/manual",
    manualRoutes({
      auth,
      users,
      catalog,
      search: deps.manualSearch,
    }),
  );
  app.route("/api/rooms", roomRoutes(roomsDeps));
  app.route("/api/invitations", invitationRoutes(roomsDeps));
  app.route(
    "/api/admin",
    adminRoutes({
      auth,
      users,
      settings,
      connections,
      publicUrl: allowedOrigin,
    }),
  );
  app.route(
    "/api/password-reset",
    passwordResetRoutes({ auth, users, trustProxy, limiter: authLimiter }),
  );

  // Better Auth: sign-out, session. Sign-up and sign-in are ours (routes/account.ts) and
  // come first. Before the /api 404.
  // Deny by default: only what the web uses reaches Better Auth. Anything else it offers
  // (change-password, update-user, list-sessions…) would skip our limits and rules.
  app.all("/api/auth/*", (c) => {
    const { pathname } = new URL(c.req.url);
    return AUTH_ENDPOINTS.has(pathname)
      ? auth.handler(c.req.raw)
      : c.json({ error: "not_found" }, 404);
  });

  // Strict: only PUBLIC_URL. Missing or foreign Origin: reject before upgrading.
  const checkOrigin: MiddlewareHandler = async (c, next) => {
    if (c.req.header("origin") !== allowedOrigin) {
      return c.json({ error: "forbidden_origin" }, 403);
    }
    await next();
  };

  // Same-origin for the home page status socket: PUBLIC_URL or the page's own host, so a tablet
  // on the LAN (opened by IP) sees the status. Only answers pong; no session, no data (D-29).
  const checkPageOrigin: MiddlewareHandler = async (c, next) => {
    const origin = c.req.header("origin");
    if (
      origin !== allowedOrigin &&
      !isLabOrigin(origin, c.req.header("host"))
    ) {
      return c.json({ error: "forbidden_origin" }, 403);
    }
    await next();
  };

  /** Upgrades to a WebSocket that answers `ping` with `pong`; `extra` adds open/close hooks. */
  const handlers = (extra?: (c: Context<Env>) => WSEvents) =>
    upgradeWebSocket((c) => {
      const events = extra?.(c);
      return {
        ...events,
        onMessage(event, ws) {
          if (typeof event.data !== "string") return;
          const parsed = parseIncomingMessage(event.data);
          if (parsed.ok && parsed.message.type === "ping") {
            ws.send(JSON.stringify(pong));
          }
          events?.onMessage?.(event, ws);
        },
      };
    });

  // Public socket for the home page status: same origin check, no session, only answers ping.
  app.get("/ws/public", checkPageOrigin, handlers());

  // Game socket: the session cookie identifies the user; no session, no upgrade.
  app.get(
    "/ws",
    checkOrigin,
    async (c, next) => {
      const user = await currentUser(auth, users, c.req.raw.headers);
      if (!user) return c.json({ error: "unauthorized" }, 401);
      c.set("user", user);
      await next();
    },
    handlers((c) => {
      const userId = c.get("user").id;
      let forget: (() => void) | undefined;
      // Each event gets a new wrapper; the underlying socket identifies the connection.
      const socket = (ws: WSContext) => ws.raw as HubSocket;
      return {
        onOpen(_event, ws) {
          forget = connections.add(userId, ws);
        },
        async onMessage(event, ws) {
          if (typeof event.data !== "string") return;
          const parsed = parseIncomingMessage(event.data);
          if (!parsed.ok || parsed.message.type !== "room.subscribe") return;
          const { roomId } = parsed.message;
          // A room you do not belong to gets no answer, like one that does not exist.
          if (!(await deps.rooms.getMemberRole(roomId, userId))) return;
          hub.subscribe(socket(ws), userId, roomId);
          ws.send(JSON.stringify({ type: "room.subscribed", roomId }));
        },
        onClose(_event, ws) {
          hub.unsubscribe(socket(ws));
          forget?.();
        },
      };
    }),
  );

  // Lab socket (F0-8), only when LAB_ENABLED is set (dev). No session: it is a lab relay.
  // The origin check accepts the page's own host, so a tablet on the LAN can connect (lab/origin.ts).
  if (config.labEnabled) {
    const labOrigin: MiddlewareHandler = async (c, next) => {
      if (!isLabOrigin(c.req.header("origin"), c.req.header("host"))) {
        return c.json({ error: "forbidden_origin" }, 403);
      }
      await next();
    };
    app.get(
      "/ws/lab",
      labOrigin,
      upgradeWebSocket(() => ({
        onOpen(_event, ws) {
          (ws.raw as ServerWebSocket<unknown>).subscribe(LAB_TOPIC);
        },
        onMessage(event, ws) {
          if (typeof event.data !== "string") return;
          const msg = parseLabIncoming(event.data);
          if (!msg) return;
          if (msg.type === "lab.move") {
            // publish() skips the sender, so the board does not receive its own move.
            const relayed: LabMoved = {
              type: "lab.moved",
              id: msg.id,
              x: msg.x,
              y: msg.y,
              serverTime: Date.now(),
            };
            (ws.raw as ServerWebSocket<unknown>).publish(
              LAB_TOPIC,
              JSON.stringify(relayed),
            );
          } else {
            const reply: LabClockReply = {
              type: "lab.clock",
              clientTime: msg.clientTime,
              serverTime: Date.now(),
            };
            ws.send(JSON.stringify(reply));
          }
        },
      })),
    );
  }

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
