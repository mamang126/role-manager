import { getConnInfo } from "@hono/bun";
import type { Actor } from "@role-manager/core";
import type { UserRecord, UsersRepository } from "@role-manager/db";
import type { Context, MiddlewareHandler } from "hono";
import type { Auth } from "./auth";
import type { RateLimiter } from "./rate-limit";

/** Hono environment shared by every route module: the authenticated user. */
export interface Env {
  Variables: { user: UserRecord };
}

/** The user behind the session cookie, read fresh from the database. `undefined` if none or deactivated. */
export async function currentUser(
  auth: Auth,
  users: UsersRepository,
  headers: Headers,
): Promise<UserRecord | undefined> {
  const session = await auth.api.getSession({ headers });
  if (!session) return undefined;
  const record = await users.get(session.user.id);
  return record?.active ? record : undefined;
}

/**
 * Like `currentUser`, with the session itself: its id (to close only its sockets) and when
 * it expires. Never extends the session: holding a socket open is not using the account.
 */
export async function currentSession(
  auth: Auth,
  users: UsersRepository,
  headers: Headers,
): Promise<
  { user: UserRecord; sessionId: string; expiresAt: number } | undefined
> {
  const session = await auth.api.getSession({
    headers,
    query: { disableRefresh: true },
  });
  if (!session) return undefined;
  const record = await users.get(session.user.id);
  if (!record?.active) return undefined;
  return {
    user: record,
    sessionId: session.session.id,
    expiresAt: new Date(session.session.expiresAt).getTime(),
  };
}

/** 401 unless there is a valid session; leaves the user in `c.var.user`. */
export function requireUser(
  auth: Auth,
  users: UsersRepository,
): MiddlewareHandler<Env> {
  return async (c, next) => {
    let user = await currentUser(auth, users, c.req.raw.headers);
    if (user && c.req.method !== "GET" && c.req.method !== "HEAD") {
      // The client decides when the body ends. Wait for it first, so that nothing checked or
      // read from here on is older than the request. Hono keeps it for the handler.
      await c.req.text();
      user = await currentUser(auth, users, c.req.raw.headers);
    }
    if (!user) return c.json({ error: "unauthorized" }, 401);
    c.set("user", user);
    await next();
  };
}

/**
 * `false`: exposed directly. `true`: behind a proxy we trust, the address is in
 * `X-Forwarded-For`. A header name: the proxy puts the address there (`cf-connecting-ip`).
 */
export type TrustProxy = boolean | string;

/** Client address for rate limits. Headers only count behind a proxy we trust. */
export function clientIp(c: Context, trustProxy: TrustProxy): string {
  if (trustProxy) {
    const header = trustProxy === true ? "x-forwarded-for" : trustProxy;
    const forwarded = c.req.header(header)?.split(",")[0]?.trim();
    if (forwarded) return forwarded;
  }
  try {
    return getConnInfo(c).remote.address ?? "unknown";
  } catch {
    // `app.request()` in tests has no socket.
    return "unknown";
  }
}

/** 429 once `limiter` refuses the client's address. */
export function limitByIp(
  limiter: RateLimiter,
  trustProxy: TrustProxy,
): MiddlewareHandler {
  return async (c, next) => {
    if (!limiter.hit(clientIp(c, trustProxy))) {
      return c.json({ error: "too_many_requests" }, 429);
    }
    await next();
  };
}

/** The permission-checking view of a signed-in user (see `can` in `packages/core`). */
export function userActor(user: UserRecord): Actor {
  return {
    kind: "user",
    userId: user.id,
    instanceRole: user.role,
    active: user.active,
  };
}
