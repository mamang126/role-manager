import type { TrustProxy } from "../http";
import { can } from "@role-manager/core";
import {
  hashToken,
  randomToken,
  type DisplaysRepository,
  type PairingsRepository,
  type RoomsRepository,
  type UsersRepository,
} from "@role-manager/db";
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { Auth } from "../auth";
import type { ConnectionRegistry } from "../connections";
import { clientIp, limitByIp, requireUser, userActor, type Env } from "../http";
import type { RateLimiter } from "../rate-limit";
import { roomAccess, allowed, type RoomEnv } from "./room-access";

/** How long a code stays valid. */
export const PAIRING_TTL_MS = 5 * 60_000;
/** Codes that do not match, tried against one request, before it is thrown away. */
export const PAIRING_MAX_FAILURES = 5;
/** Cookie with the secret of a pairing request, only on `/api/displays`. */
export const PAIRING_COOKIE = "role-manager.pairing";
/** A paired screen keeps its credential for this long (the longest a cookie may last). */
const DISPLAY_COOKIE_MAX_AGE_S = 400 * 24 * 3600;
/** Tries to find a code no other live request has. 10^6 codes and few live requests: it never runs out. */
const CODE_TRIES = 10;

/**
 * Limits, per window of 15 minutes. Asking for codes is per address. Guessing is limited twice,
 * by address and by account, and counts every lookup and every confirmation, right or wrong:
 * a person needs two to pair a screen.
 */
export const PAIRING_LIMITS = {
  requests: { max: 20, windowMs: 15 * 60_000 },
  attemptsByIp: { max: 30, windowMs: 15 * 60_000 },
  attemptsByUser: { max: 15, windowMs: 15 * 60_000 },
  /** Lookups of the whole instance: several accounts cannot together comb the live codes. */
  lookupsAll: { max: 30, windowMs: 15 * 60_000 },
} as const;

export interface PairingLimiters {
  lookupsAll: RateLimiter;
  requests: RateLimiter;
  attemptsByIp: RateLimiter;
  attemptsByUser: RateLimiter;
}

export interface DisplayRoutesDeps {
  auth: Auth;
  users: UsersRepository;
  rooms: RoomsRepository;
  displays: DisplaysRepository;
  pairings: PairingsRepository;
  connections: ConnectionRegistry;
  /** Cookie of a paired screen's credential. */
  displayCookie: string;
  /** Origin of PUBLIC_URL, with no path. */
  publicUrl: string;
  trustProxy: TrustProxy;
  limiters: PairingLimiters;
  /** Key of the code HMAC. It lives in memory: a restart drops the requests in flight (5 minutes). */
  codeKey: Uint8Array;
  now: () => number;
  /** The screens of a room changed (revoked): presence tells the game master. */
  onDisplaysChanged?: (roomId: string) => void;
}

const codeSchema = z.string().regex(/^\d{6}$/);
const lookupSchema = z.object({ code: codeSchema });
const confirmSchema = z.object({
  pairingId: z.string().min(1).max(100),
  code: codeSchema,
  roomId: z.string().min(1).max(100),
  label: z.string().trim().min(1).max(100),
});

const invalidCode = { error: "invalid_code" } as const;
const noStore = { "cache-control": "no-store" } as const;

/**
 * The code is an HMAC, not a plain hash: with only 10^6 codes, any hash a database leak
 * exposes could be reversed in milliseconds, but not without the key, which is never stored.
 * It is deterministic, so a code can still be looked up.
 */
export function hashCode(key: Uint8Array, code: string): string {
  return new Bun.CryptoHasher("sha256", key).update(code).digest("hex");
}

/** Six digits from a cryptographic source, with no modulo bias. */
export function randomCode(): string {
  const limit = 4_294_000_000; // largest multiple of 10^6 that fits in 32 bits
  const buffer = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buffer);
    const value = buffer[0] ?? limit;
    if (value < limit) return String(value % 1_000_000).padStart(6, "0");
  }
}

/** `POST/GET /api/displays/...`: the screen asks, the game master confirms. */
export function displayRoutes(deps: DisplayRoutesDeps) {
  const app = new Hono<Env>();
  const secure = deps.publicUrl.startsWith("https:");
  const cookieBase = { httpOnly: true, sameSite: "Lax", secure } as const;

  // A screen is no user: it has no session. Asking for a code takes the right `Origin`, like
  // any browser POST of ours (a request without one is refused too, unlike the other routes).
  app.post(
    "/pairing",
    async (c, next) => {
      if (c.req.header("origin") !== deps.publicUrl) {
        return c.json({ error: "forbidden_origin" }, 403);
      }
      await next();
    },
    limitByIp(deps.limiters.requests, deps.trustProxy),
    async (c) => {
      const now = deps.now();
      const secret = randomToken();
      const previous = getCookie(c, PAIRING_COOKIE);
      const userAgent = c.req.header("user-agent") ?? "";
      for (let i = 0; i < CODE_TRIES; i++) {
        const code = randomCode();
        const pairing = await deps.pairings.create({
          codeHash: hashCode(deps.codeKey, code),
          secretHash: hashToken(secret),
          userAgent,
          now,
          ttlMs: PAIRING_TTL_MS,
          replacesSecretHash: previous ? hashToken(previous) : undefined,
        });
        if (!pairing) continue;
        // The secret travels only in this cookie, never in the URL or the body.
        setCookie(c, PAIRING_COOKIE, secret, {
          ...cookieBase,
          path: "/api/displays",
          maxAge: PAIRING_TTL_MS / 1000,
        });
        return c.json(
          {
            code,
            url: `${deps.publicUrl}/pair?code=${code}`,
            expiresAt: pairing.expiresAt,
            // The screen's clock may not be the server's: it counts down from this.
            expiresInMs: pairing.expiresAt - now,
          },
          201,
          noStore,
        );
      }
      return c.json({ error: "unavailable" }, 503);
    },
  );

  // The screen asks how its request is going. The first answer after a confirmation hands
  // over the credential, in a cookie, and no answer ever does it again.
  app.get("/pairing", async (c) => {
    const secret = getCookie(c, PAIRING_COOKIE);
    if (!secret) return c.json({ error: "not_found" }, 404, noStore);
    const credential = randomToken();
    const claim = await deps.pairings.claim({
      secretHash: hashToken(secret),
      credentialHash: hashToken(credential),
      now: deps.now(),
    });
    if (!claim) return c.json({ error: "not_found" }, 404, noStore);
    if (claim.delivered) {
      setCookie(c, deps.displayCookie, credential, {
        ...cookieBase,
        path: "/",
        maxAge: DISPLAY_COOKIE_MAX_AGE_S,
      });
      deleteCookie(c, PAIRING_COOKIE, { path: "/api/displays" });
    }
    return c.json(
      {
        status: claim.status,
        expiresAt: claim.expiresAt,
        expiresInMs: Math.max(0, claim.expiresAt - deps.now()),
      },
      200,
      noStore,
    );
  });

  // Is this browser a paired, not revoked screen? A dead credential is cleared here, so the
  // page can fall back to asking for a code (a refused WebSocket upgrade says nothing).
  app.get("/current", async (c) => {
    const credential = getCookie(c, deps.displayCookie);
    const display = credential
      ? await deps.displays.getByCredentialHash(hashToken(credential))
      : undefined;
    if (!display || display.revokedAt !== null) {
      if (credential) deleteCookie(c, deps.displayCookie, { path: "/" });
      return c.json({ error: "unauthorized" }, 401, noStore);
    }
    return c.json({ paired: true }, 200, noStore);
  });

  /** The game master's side: a session, and the limits on guessing. */
  const guarded = [
    requireUser(deps.auth, deps.users),
    async (c: Context<Env>, next: () => Promise<void>) => {
      const ip = clientIp(c, deps.trustProxy);
      if (
        !deps.limiters.attemptsByIp.hit(ip) ||
        !deps.limiters.attemptsByUser.hit(c.get("user").id)
      ) {
        return c.json({ error: "too_many_requests" }, 429);
      }
      await next();
    },
  ] as const;

  // Step one: the code on the screen shows which request it is, and what device made it.
  app.post("/pairing/lookup", ...guarded, async (c) => {
    const parsed = lookupSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(invalidCode, 400);
    // Only someone who runs a table has any use for a code.
    const mine = await deps.rooms.listForUser(c.get("user").id);
    if (!mine.some((r) => r.role === "gm")) {
      return c.json({ error: "forbidden" }, 403);
    }
    // A slot of the instance-wide limit, only for game masters: others cannot spend it.
    if (!deps.limiters.lookupsAll.hit("all")) {
      return c.json({ error: "too_many_requests" }, 429);
    }
    const found = await deps.pairings.findLiveByCode(
      hashCode(deps.codeKey, parsed.data.code),
      deps.now(),
    );
    if (!found) return c.json(invalidCode, 404);
    return c.json({
      pairingId: found.id,
      userAgent: found.userAgent,
      requestedAt: found.createdAt,
      expiresAt: found.expiresAt,
    });
  });

  // Step two: the code again, for that request. A code that does not match counts against
  // the request, and the fifth failure kills it.
  app.post("/pairing/confirm", ...guarded, async (c) => {
    const parsed = confirmSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) return c.json(invalidCode, 400);
    const { pairingId, code, roomId, label } = parsed.data;
    const user = c.get("user");
    const room = await deps.rooms.get(roomId);
    const role = room
      ? await deps.rooms.getMemberRole(room.id, user.id)
      : undefined;
    // Not a member: the room does not exist, as everywhere else.
    if (!room || !role) return c.json({ error: "not_found" }, 404);
    if (
      !can(userActor(user), "room.displays.manage", {
        roomId: room.id,
        memberRole: role,
      })
    ) {
      return c.json({ error: "forbidden" }, 403);
    }
    if (room.archivedAt !== null) {
      return c.json({ error: "room_archived" }, 409);
    }
    const result = await deps.pairings.attempt({
      pairingId,
      codeHash: hashCode(deps.codeKey, code),
      now: deps.now(),
      maxFailures: PAIRING_MAX_FAILURES,
      confirm: { roomId: room.id, userId: user.id, label },
    });
    // Wrong, expired, used and thrown away all look the same.
    if (!result.ok) return c.json(invalidCode, 400);
    return c.json({ ok: true });
  });

  return app;
}

/** `/api/rooms/:roomId/displays`: the game master sees the screens of a room and revokes them. */
export function roomDisplayRoutes(deps: DisplayRoutesDeps) {
  const app = new Hono<RoomEnv>();
  const guard = [
    requireUser(deps.auth, deps.users),
    roomAccess(deps.rooms),
  ] as const;

  app.get("/:roomId/displays", ...guard, async (c) => {
    if (!allowed(c, "room.displays.manage")) {
      return c.json({ error: "forbidden" }, 403);
    }
    const list = await deps.displays.listByRoom(c.get("room").id);
    // Never the credential, nor its hash.
    return c.json(
      list.map((d) => ({
        id: d.id,
        label: d.label,
        createdAt: d.createdAt,
        lastSeenAt: d.lastSeenAt,
        revoked: d.revokedAt !== null,
      })),
    );
  });

  app.delete("/:roomId/displays/:displayId", ...guard, async (c) => {
    if (!allowed(c, "room.displays.manage")) {
      return c.json({ error: "forbidden" }, 403);
    }
    const display = await deps.displays.get(c.req.param("displayId"));
    // A screen of another room does not exist as far as this one knows.
    if (!display || display.roomId !== c.get("room").id) {
      return c.json({ error: "not_found" }, 404);
    }
    const revoked = await deps.displays.revoke(display.id);
    if (!revoked) return c.json({ error: "not_found" }, 404);
    // At once: its sockets are cut, and its cookie no longer opens a new one.
    deps.connections.closeDisplay(display.id);
    deps.onDisplaysChanged?.(display.roomId);
    return c.json({ ok: true });
  });

  return app;
}
