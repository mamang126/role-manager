import { can } from "@role-manager/core";
import type { UsersRepository } from "@role-manager/db";
import { Hono, type MiddlewareHandler } from "hono";
import type { Auth } from "../auth";
import { requireUser, userActor, type Env } from "../http";

export const PASSWORD_RESET_TTL_MS = 24 * 3_600_000;

export interface AdminDeps {
  auth: Auth;
  users: UsersRepository;
  publicUrl: string;
}

/** 403 unless the signed-in user is an administrator. Needs `requireUser` before it. */
const requireAdmin: MiddlewareHandler<Env> = async (c, next) => {
  if (!can(userActor(c.get("user")), "instance.users.manage")) {
    return c.json({ error: "forbidden" }, 403);
  }
  await next();
};

/**
 * `/api/admin`: instance administration. Nothing here reads room content (D-28): the
 * administrator manages accounts, not games.
 */
export function adminRoutes(deps: AdminDeps) {
  const app = new Hono<Env>();
  const { users } = deps;

  app.use("*", requireUser(deps.auth, deps.users), requireAdmin);

  // The administrator gets a link, never a password: the user chooses their own.
  app.post("/users/:userId/password-reset", async (c) => {
    const target = await users.get(c.req.param("userId"));
    if (!target) return c.json({ error: "not_found" }, 404);
    if (!target.active) return c.json({ error: "user_inactive" }, 409);
    const { token, expiresAt } = await users.createPasswordReset({
      userId: target.id,
      createdBy: c.get("user").id,
      ttlMs: PASSWORD_RESET_TTL_MS,
    });
    return c.json({ url: `${deps.publicUrl}/reset/${token}`, expiresAt }, 201);
  });

  return app;
}
