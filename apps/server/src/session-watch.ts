import type { UsersRepository } from "@role-manager/db";
import { CLOSE_CODES } from "@role-manager/protocol";
import type { Auth } from "./auth";
import type { Closable } from "./connections";
import { currentSession } from "./http";

/**
 * How often an open socket's session is read again, at most. Between checks a revoked
 * session (password reset, another tab signing out without our hook) may still receive
 * for this long; an expired one never does, because the expiry is checked every time.
 */
export const SESSION_RECHECK_MS = 60_000;

interface Watched {
  sessionId: string;
  expiresAt: number;
  checkedAt: number;
  /** Only the cookie of the upgrade request, to ask Better Auth again. */
  headers: Headers;
  dead: boolean;
}

/**
 * Whether the session behind each game socket is still valid. Asked before sending
 * anything to a socket and before acting on what it sends. A dead session closes the
 * socket with `sessionEnded`.
 */
export function createSessionWatch(deps: {
  auth: Auth;
  users: UsersRepository;
  now: () => number;
}) {
  const watched = new WeakMap<object, Watched>();
  /** Sockets without a session (displays) are judged elsewhere. */
  const exempt = new WeakSet<object>();

  return {
    watch(
      socket: object,
      session: { sessionId: string; expiresAt: number; cookie: string },
    ) {
      watched.set(socket, {
        sessionId: session.sessionId,
        expiresAt: session.expiresAt,
        checkedAt: deps.now(),
        headers: new Headers({ cookie: session.cookie }),
        dead: false,
      });
    },
    exempt(socket: object) {
      exempt.add(socket);
    },
    async alive(socket: Partial<Closable>): Promise<boolean> {
      if (exempt.has(socket)) return true;
      const entry = watched.get(socket);
      // A socket we know nothing about gets nothing.
      if (!entry || entry.dead) return false;
      const t = deps.now();
      if (t < entry.expiresAt && t - entry.checkedAt < SESSION_RECHECK_MS) {
        return true;
      }
      // Better Auth may have extended the session since (HTTP use): ask before closing.
      const fresh = await currentSession(deps.auth, deps.users, entry.headers);
      if (
        fresh &&
        fresh.sessionId === entry.sessionId &&
        fresh.expiresAt > t &&
        !entry.dead
      ) {
        entry.expiresAt = fresh.expiresAt;
        entry.checkedAt = t;
        return true;
      }
      entry.dead = true;
      try {
        socket.close?.(CLOSE_CODES.sessionEnded, "session_ended");
      } catch {
        // Already closing.
      }
      return false;
    },
  };
}

export type SessionWatch = ReturnType<typeof createSessionWatch>;
