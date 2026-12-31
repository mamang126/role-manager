import type { TrustProxy } from "../http";
import type { UsersRepository } from "@role-manager/db";
import { Hono } from "hono";
import { z } from "zod";
import { CLOSE_CODES } from "@role-manager/protocol";
import type { Auth } from "../auth";
import type { ConnectionRegistry } from "../connections";
import { limitByIp } from "../http";
import type { RateLimiter } from "../rate-limit";

export interface PasswordResetDeps {
  auth: Auth;
  users: UsersRepository;
  connections: ConnectionRegistry;
  trustProxy: TrustProxy;
  limiter: RateLimiter;
}

const schema = z.object({ password: z.string().min(8).max(128) });
const invalid = { error: "invalid_link" } as const;

/** `/api/password-reset/:token`: public, the link itself is the credential. */
export function passwordResetRoutes(deps: PasswordResetDeps) {
  const app = new Hono();

  app.post("/:token", limitByIp(deps.limiter, deps.trustProxy), async (c) => {
    const parsed = schema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);

    const userId = await deps.users.consumePasswordReset(c.req.param("token"));
    if (!userId) return c.json(invalid, 404);

    const context = await deps.auth.$context;
    const hash = await context.password.hash(parsed.data.password);
    await context.internalAdapter.updatePassword(userId, hash);
    // The old password may be known to someone else: no session survives the change.
    await deps.users.revokeSessions(userId);
    deps.connections.closeUser(
      userId,
      "session_revoked",
      CLOSE_CODES.sessionEnded,
    );
    return c.json({ ok: true });
  });

  return app;
}
