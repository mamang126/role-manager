import { upgradeWebSocket } from "@hono/bun";
import {
  hashToken,
  type AssetsRepository,
  type CharactersRepository,
  type CombatRepository,
  type DisplayRecord,
  type DisplaysRepository,
  type PairingsRepository,
  type RollsRepository,
  type InvitationsRepository,
  type ManualSearchRepository,
  type RoomsRepository,
  type ScenesRepository,
  type SettingsRepository,
  type UsersRepository,
} from "@role-manager/db";
import {
  CLOSE_CODES,
  HEARTBEAT_IDLE_CLOSE_MS,
  isBoardIntent,
  parseIncomingMessage,
  type PongMessage,
  type ProtocolMessage,
} from "@role-manager/protocol";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import type { WSContext, WSEvents, WSMessageReceive } from "hono/ws";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";
import type { ServerWebSocket } from "bun";
import type { Auth } from "./auth";
import { createBoardHub } from "./board-hub";
import type { ServerConfig } from "./config";
import {
  createConnectionRegistry,
  type ConnectionRegistry,
} from "./connections";
import { currentSession, type Env } from "./http";
import { createRateLimiter, type RateLimiterOptions } from "./rate-limit";
import { createPresence } from "./presence";
import { createRoomHub, type HubSocket } from "./room-hub";
import { createSessionWatch } from "./session-watch";
import { createMessageLimiter, isTooBig } from "./socket-limits";
import { accountRoutes } from "./routes/account";
import {
  loadBestiary,
  loadCatalog,
  type Catalog,
} from "@role-manager/system-dnd5e/content";
import { adminRoutes } from "./routes/admin";
import { characterRoutes, roomCharacterRoutes } from "./routes/characters";
import {
  combatRoutes,
  createCombatService,
  displayCombatRoutes,
} from "./routes/combat";
import { displayRollRoutes, rollRoutes, roomRollRoutes } from "./routes/rolls";
import { displayGifRoutes, roomGifRoutes } from "./routes/gifs";
import { manualRoutes } from "./routes/manual";
import { passwordResetRoutes } from "./routes/password-reset";
import { invitationRoutes } from "./routes/invitations";
import {
  displayRoutes,
  PAIRING_LIMITS,
  roomDisplayRoutes,
  type DisplayRoutesDeps,
} from "./routes/displays";
import { roomRoutes } from "./routes/rooms";
import { assetRoutes, roomAssetRoutes } from "./routes/assets";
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
  combat: CombatRepository;
  scenes: ScenesRepository;
  displays: DisplaysRepository;
  pairings: PairingsRepository;
  assets: AssetsRepository;
  /** The manual of the bundled game system. Defaults to the bundled content. */
  manual?: Catalog;
  auth: Auth;
  config: Pick<ServerConfig, "publicUrl" | "webDistDir"> & {
    /** Folder for uploaded files. Without it, a temporary folder (tests). */
    dataDir?: string;
    labEnabled?: boolean;
    trustProxy?: boolean;
    clientIpHeader?: string;
    giphyApiKey?: string;
  };
  /** Open sockets by user. Created here unless a test needs to look inside. */
  connections?: ConnectionRegistry;
  /** Rate limit overrides (tests). Defaults per address in 15 minutes: 10 sign-in or sign-up attempts, 30 invitation attempts. */
  limits?: {
    auth?: Partial<RateLimiterOptions>;
    /** Failed sign-ins per account. */
    account?: Partial<RateLimiterOptions>;
    invitations?: Partial<RateLimiterOptions>;
    /** Codes asked for, per address (F4-11). */
    pairingRequests?: Partial<RateLimiterOptions>;
    /** Lookups and confirmations of a code, per address and per user. */
    pairingAttemptsByIp?: Partial<RateLimiterOptions>;
    pairingAttemptsByUser?: Partial<RateLimiterOptions>;
    /** Lookups of the whole instance. */
    pairingLookupsAll?: Partial<RateLimiterOptions>;
  };
  /** Clock for socket limits and session checks. Tests move it; defaults to `Date.now`. */
  clock?: () => number;
  /** Presence of a room (F4-13). Tests shorten the wait between messages. */
  presence?: { minIntervalMs?: number };
  /**
   * Silent sockets (F4-13). A game or display socket that sends nothing for `idleMs` is closed;
   * `checkMs` is how often that is looked at. Tests shorten both; they use the real clock.
   */
  heartbeat?: { idleMs?: number; checkMs?: number };
}

/**
 * Cookie that holds a paired display's read-only credential (F4-11 sets it, httpOnly, on
 * this origin). Only its SHA-256 is stored. Not in the URL: URLs end up in logs.
 */
export const DISPLAY_COOKIE = "role-manager.display";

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
 * WebSocket policy (D-32, F4-4): valid `ping` gets `pong`; invalid JSON, unknown or invalid
 * messages, binary frames and events sent by a client are silently ignored, but count
 * against the per-second limit. Oversized frames and floods close the socket
 * (`CLOSE_CODES`). The only answer to a refused intent is `board.rejected`, and only to a
 * game master: anyone else who may not write gets silence.
 */
export function createApp(deps: AppDeps) {
  const { settings, users, rooms, invitations, auth, config, limits } = deps;
  const app = new Hono<Env>();
  const connections = deps.connections ?? createConnectionRegistry();
  const clock = deps.clock ?? Date.now;
  const sessions = createSessionWatch({ auth, users, now: clock });
  // The hub tells who watches each room and the presence tells the room about it.
  const hub = createRoomHub(deps.rooms, {
    alive: sessions.alive,
    onChange: (roomId) => presence.changed(roomId),
  });
  const presence = createPresence({
    hub,
    connections,
    rooms: deps.rooms,
    displays: deps.displays,
    ...deps.presence,
  });
  const idleMs = deps.heartbeat?.idleMs ?? HEARTBEAT_IDLE_CLOSE_MS;
  const idleCheckMs = deps.heartbeat?.checkMs ?? 5000;
  const board = createBoardHub({
    // The combat follows the tokens of its creatures (D-93). It is created further down.
    watch: (roomId) => combat.watch(roomId),
    scenes: deps.scenes,
    rooms: deps.rooms,
    users,
    displays: deps.displays,
    alive: sessions.alive,
    now: clock,
  });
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

  const trustProxy = config.trustProxy
    ? (config.clientIpHeader ?? true)
    : false;
  // Failed sign-ins per account: whatever address they come from.
  const accountLimiter = createRateLimiter({
    max: 10,
    windowMs: 15 * 60_000,
    ...limits?.account,
  });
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
      accountLimiter,
    }),
  );

  const roomsDeps = {
    auth,
    users,
    rooms,
    invitations,
    hub,
    publicUrl: allowedOrigin,
    trustProxy,
    invitationLimiter: createRateLimiter({
      max: 30,
      windowMs: 15 * 60_000,
      ...limits?.invitations,
    }),
  };
  const catalog = deps.manual ?? loadCatalog();
  const combatDeps = {
    auth,
    users,
    rooms,
    characters: deps.characters,
    combat: deps.combat,
    rolls: deps.rolls,
    displays: deps.displays,
    scenes: deps.scenes,
    board,
    catalog,
    bestiary: loadBestiary(),
    hub,
    connections,
    displayCookie: DISPLAY_COOKIE,
  };
  const combat = createCombatService(combatDeps);
  const charactersDeps = {
    auth,
    users,
    rooms,
    characters: deps.characters,
    hub,
    catalog,
    onSheetChanged: combat.sheetChanged,
  };
  app.route("/api/characters", characterRoutes(charactersDeps));
  app.route("/api/rooms", roomCharacterRoutes(charactersDeps));
  const rollDeps = {
    ...charactersDeps,
    rolls: deps.rolls,
    connections,
    onInitiative: combat.initiativeRolled,
  };
  app.route("/api/rolls", rollRoutes(rollDeps));
  app.route("/api/rooms", roomRollRoutes(rollDeps));
  app.route("/api/rooms", combatRoutes(combatDeps, combat));
  app.route("/api/displays", displayCombatRoutes(combatDeps, combat));
  app.route(
    "/api/manual",
    manualRoutes({
      auth,
      users,
      catalog,
      search: deps.manualSearch,
    }),
  );
  const assetDeps = {
    auth,
    users,
    rooms,
    characters: deps.characters,
    scenes: deps.scenes,
    displays: deps.displays,
    assets: deps.assets,
    dataDir: config.dataDir ?? join(tmpdir(), "role-manager-data"),
    displayCookie: DISPLAY_COOKIE,
  };
  const displayDeps: DisplayRoutesDeps = {
    auth,
    users,
    rooms,
    displays: deps.displays,
    pairings: deps.pairings,
    connections,
    displayCookie: DISPLAY_COOKIE,
    publicUrl: allowedOrigin,
    trustProxy,
    limiters: {
      requests: createRateLimiter({
        ...PAIRING_LIMITS.requests,
        now: clock,
        ...limits?.pairingRequests,
      }),
      attemptsByIp: createRateLimiter({
        ...PAIRING_LIMITS.attemptsByIp,
        now: clock,
        ...limits?.pairingAttemptsByIp,
      }),
      attemptsByUser: createRateLimiter({
        ...PAIRING_LIMITS.attemptsByUser,
        now: clock,
        ...limits?.pairingAttemptsByUser,
      }),
      lookupsAll: createRateLimiter({
        ...PAIRING_LIMITS.lookupsAll,
        now: clock,
        ...limits?.pairingLookupsAll,
      }),
    },
    codeKey: crypto.getRandomValues(new Uint8Array(32)),
    now: clock,
    onDisplaysChanged: (roomId: string) => presence.changed(roomId),
  };
  app.route("/api/displays", displayRoutes(displayDeps));
  app.route(
    "/api/displays",
    displayRollRoutes({
      displays: deps.displays,
      rolls: deps.rolls,
      catalog,
      displayCookie: DISPLAY_COOKIE,
    }),
  );
  app.route("/api/rooms", roomDisplayRoutes(displayDeps));
  const gifDeps = {
    auth: deps.auth,
    users,
    rooms: deps.rooms,
    displays: deps.displays,
    displayCookie: DISPLAY_COOKIE,
    apiKey: config.giphyApiKey,
  };
  app.route("/api/rooms", roomGifRoutes(gifDeps));
  app.route("/api/displays", displayGifRoutes(gifDeps));
  app.route("/api/rooms", roomAssetRoutes(assetDeps));
  app.route("/api/assets", assetRoutes(assetDeps));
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
    passwordResetRoutes({
      auth,
      users,
      connections,
      trustProxy,
      limiter: authLimiter,
    }),
  );

  // Better Auth: sign-out, session. Sign-up and sign-in are ours (routes/account.ts) and
  // come first. Before the /api 404.
  // Deny by default: only what the web uses reaches Better Auth. Anything else it offers
  // (change-password, update-user, list-sessions…) would skip our limits and rules.
  app.all("/api/auth/*", async (c) => {
    const { pathname } = new URL(c.req.url);
    if (!AUTH_ENDPOINTS.has(pathname)) {
      return c.json({ error: "not_found" }, 404);
    }
    if (pathname !== "/api/auth/sign-out") return auth.handler(c.req.raw);
    // Signing out closes the sockets of this session only; other devices stay connected.
    const signedOut = await currentSession(auth, users, c.req.raw.headers);
    const res = await auth.handler(c.req.raw);
    if (res.ok && signedOut) connections.closeSession(signedOut.sessionId);
    return res;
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

  // Each event gets a new wrapper; the underlying socket identifies the connection.
  const socketOf = (ws: WSContext) => ws.raw as HubSocket & ServerWebSocket;

  /**
   * Upgrades to a WebSocket with the limits of every socket (D-32 and F4-4):
   * - a frame above `MAX_MESSAGE_BYTES` closes it (`messageTooBig`);
   * - every frame counts against `MAX_MESSAGES_PER_SECOND`, valid or not; above it they are
   *   dropped unread, and past `MAX_DROPPED_PER_SECOND` drops it is closed (`tooManyMessages`);
   * - binary frames, invalid JSON and unknown or invalid messages are ignored in silence;
   * - a valid `ping` gets `pong`.
   * Messages of one socket are handled one after another, in the order they came.
   * `extra` adds open and close hooks and handles every other valid message.
   */
  const handlers = (
    extra?: (c: Context<Env>) => Omit<WSEvents, "onMessage"> & {
      onText?: (
        message: ProtocolMessage,
        ws: WSContext,
      ) => Promise<void> | void;
    },
    /** `idle`: close the socket if it sends nothing for `idleMs` (not for the public one). */
    { idle = false }: { idle?: boolean } = {},
  ) =>
    upgradeWebSocket((c) => {
      const events = extra?.(c);
      const limiter = createMessageLimiter({ now: clock });
      let closed = false;
      // Real time on purpose: the test clock jumps, and a lost network is a matter of real time.
      let lastHeard = Date.now();
      let watchdog: ReturnType<typeof setInterval> | undefined;
      let finished = false;
      /** Runs once, whether the socket closed or was found silent. */
      const finish = (event: CloseEvent, ws: WSContext) => {
        if (finished) return;
        finished = true;
        closed = true;
        clearInterval(watchdog);
        events?.onClose?.(event, ws);
      };
      let queue = Promise.resolve();
      const shut = (ws: WSContext, code: number, reason: string) => {
        closed = true;
        ws.close(code, reason);
      };
      return {
        onOpen(event, ws) {
          if (idle) {
            lastHeard = Date.now();
            watchdog = setInterval(() => {
              if (Date.now() - lastHeard < idleMs) return;
              // Nothing, not even a ping: the network is gone. Forget it now; the close
              // handshake of a dead connection may never finish.
              const code = CLOSE_CODES.idle;
              try {
                ws.close(code, "idle");
              } catch {
                // Already closing.
              }
              finish(new CloseEvent("close", { code, reason: "idle" }), ws);
            }, idleCheckMs);
          }
          return events?.onOpen?.(event, ws);
        },
        onError: events?.onError,
        onClose: (event, ws) => finish(event, ws),
        onMessage(event: { data: WSMessageReceive }, ws) {
          lastHeard = Date.now();
          if (closed) return;
          if (isTooBig(event.data)) {
            return shut(ws, CLOSE_CODES.messageTooBig, "message_too_big");
          }
          const verdict = limiter.hit();
          if (verdict === "close") {
            return shut(ws, CLOSE_CODES.tooManyMessages, "too_many_messages");
          }
          if (verdict === "drop" || typeof event.data !== "string") return;
          const parsed = parseIncomingMessage(event.data);
          if (!parsed.ok) return;
          const message = parsed.message;
          queue = queue
            .then(async () => {
              if (closed) return;
              if (message.type === "ping") {
                ws.send(JSON.stringify(pong));
                return;
              }
              await events?.onText?.(message, ws);
            })
            .catch((error: unknown) => {
              console.error("ws: a message failed", error);
            });
        },
      };
    });

  // Public socket for the home page status: same origin check, no session, only answers ping.
  app.get("/ws/public", checkPageOrigin, handlers());

  /** Session found when upgrading `/ws`, keyed by its request. */
  const upgrades = new WeakMap<
    Request,
    NonNullable<Awaited<ReturnType<typeof currentSession>>>
  >();

  // Game socket: the session cookie identifies the user; no session, no upgrade.
  app.get(
    "/ws",
    checkOrigin,
    async (c, next) => {
      const found = await currentSession(auth, users, c.req.raw.headers);
      if (!found) return c.json({ error: "unauthorized" }, 401);
      c.set("user", found.user);
      upgrades.set(c.req.raw, found);
      await next();
    },
    handlers(
      (c) => {
        const session = upgrades.get(c.req.raw);
        if (!session) throw new Error("/ws upgraded without a session");
        const userId = session.user.id;
        const cookie = c.req.header("cookie") ?? "";
        let forget: (() => void) | undefined;
        return {
          onOpen(_event, ws) {
            const socket = socketOf(ws);
            sessions.watch(socket, { ...session, cookie });
            forget = connections.add(socket, {
              kind: "user",
              userId,
              sessionId: session.sessionId,
            });
          },
          async onText(message, ws) {
            const socket = socketOf(ws);
            // Nothing is done for a socket whose session has ended (it is closed now).
            if (!(await sessions.alive(socket))) return;
            if (message.type === "room.subscribe") {
              const { roomId } = message;
              // A room you do not belong to gets no answer, like one that does not exist.
              const role = await deps.rooms.getMemberRole(roomId, userId);
              if (!role) return;
              board.leave(socket);
              hub.subscribe(socket, userId, roomId);
              ws.send(JSON.stringify({ type: "room.subscribed", roomId }));
              // Who is here now, as this member may see it; later changes arrive grouped.
              ws.send(JSON.stringify(await presence.view(roomId, role)));
              // Then the board as this member may see it (D-64).
              await board.join(socket, { kind: "user", userId }, roomId);
              return;
            }
            // From a client, only intents: an event sent by a client is ignored.
            if (isBoardIntent(message)) await board.handle(socket, message);
          },
          onClose(_event, ws) {
            const socket = socketOf(ws);
            hub.unsubscribe(socket);
            board.leave(socket);
            forget?.();
          },
        };
      },
      { idle: true },
    ),
  );

  /** Display found when upgrading `/ws/display`, keyed by its request. */
  const displayUpgrades = new WeakMap<Request, DisplayRecord>();

  // Display socket (F4-4 designs it, F4-11 pairs): a paired screen is not a user. Its
  // read-only credential, in a cookie, identifies it; it gets only the `display` view of
  // its room and sends no changes. A revoked display is refused, and cut if connected.
  app.get(
    "/ws/display",
    checkOrigin,
    async (c, next) => {
      const credential = getCookie(c, DISPLAY_COOKIE);
      const display = credential
        ? await deps.displays.getByCredentialHash(hashToken(credential))
        : undefined;
      if (!display || display.revokedAt !== null) {
        return c.json({ error: "unauthorized" }, 401);
      }
      displayUpgrades.set(c.req.raw, display);
      await next();
    },
    handlers(
      (c) => {
        const display = displayUpgrades.get(c.req.raw);
        if (!display) throw new Error("/ws/display upgraded without a display");
        let forget: (() => void) | undefined;
        return {
          async onOpen(_event, ws) {
            const socket = socketOf(ws);
            sessions.exempt(socket);
            forget = connections.add(socket, {
              kind: "display",
              displayId: display.id,
              roomId: display.roomId,
            });
            // Revoked between the upgrade and now: cut it, as `closeDisplay` would have.
            const fresh = await deps.displays.get(display.id);
            if (!fresh || fresh.revokedAt !== null) {
              ws.close(CLOSE_CODES.forbidden, "display_revoked");
              return;
            }
            await deps.displays.touch(display.id);
            await board.join(
              socket,
              { kind: "display", displayId: display.id },
              display.roomId,
            );
            presence.changed(display.roomId);
          },
          async onText(message, ws) {
            // A display may only ask for the scene again; `board.handle` refuses the rest.
            if (message.type === "board.sync") {
              await board.handle(socketOf(ws), message);
            }
          },
          onClose(_event, ws) {
            board.leave(socketOf(ws));
            forget?.();
            presence.changed(display.roomId);
          },
        };
      },
      { idle: true },
    ),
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
        return new Response(
          file,
          target.toLowerCase().endsWith(".html")
            ? { headers: FRAME_HEADERS }
            : undefined,
        );
      }
    }
    const index = Bun.file(join(webRoot, "index.html"));
    if (await index.exists()) {
      return new Response(index, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          ...FRAME_HEADERS,
        },
      });
    }
    return c.text("Web not built", 404);
  });

  // `stop` is for tests and a clean shutdown: no presence is sent after it.
  return Object.assign(app, { stop: () => presence.stop() });
}

/** Nobody may embed the web in a frame (clickjacking). Only for the HTML the app serves. */
const FRAME_HEADERS = {
  "content-security-policy": "frame-ancestors 'none'",
  "x-frame-options": "DENY",
} as const;

export type App = ReturnType<typeof createApp>;
