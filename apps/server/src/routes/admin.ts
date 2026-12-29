import { can } from "@role-manager/core";
import {
  LastAdminError,
  type SettingsRepository,
  type UsersRepository,
} from "@role-manager/db";
import { Hono, type MiddlewareHandler } from "hono";
import type { Auth } from "../auth";
import type { ConnectionRegistry } from "../connections";
import { requireUser, userActor, type Env } from "../http";
import {
  getRegistrationMode,
  registrationModeSchema,
  setRegistrationMode,
} from "../instance-settings";
import { z } from "zod";

export const PASSWORD_RESET_TTL_MS = 24 * 3_600_000;

export interface AdminDeps {
  auth: Auth;
  users: UsersRepository;
  settings: SettingsRepository;
  connections: ConnectionRegistry;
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

  app.get("/users", async (c) => c.json(await users.list()));

  async function setActive(userId: string, active: boolean) {
    const done = await users.setActive(userId, active);
    // Deactivating also cuts the sockets already open: a session deleted from the database
    // would otherwise keep a live connection until the browser closes it.
    if (done && !active) deps.connections.closeUser(userId);
    return done;
  }

  for (const [path, active] of [
    ["deactivate", false],
    ["reactivate", true],
  ] as const) {
    app.post(`/users/:userId/${path}`, async (c) => {
      try {
        const done = await setActive(c.req.param("userId"), active);
        return done
          ? c.json({ ok: true })
          : c.json({ error: "not_found" }, 404);
      } catch (error) {
        if (error instanceof LastAdminError) {
          return c.json({ error: "last_admin" }, 409);
        }
        throw error;
      }
    });
  }

  app.get("/settings", async (c) =>
    c.json({ registration: await getRegistrationMode(deps.settings) }),
  );

  app.put("/settings", async (c) => {
    const parsed = z
      .object({ registration: registrationModeSchema })
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    await setRegistrationMode(deps.settings, parsed.data.registration);
    return c.json(parsed.data);
  });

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
