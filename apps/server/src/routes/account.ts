import type { TrustProxy } from "../http";
import type {
  InvitationsRepository,
  SettingsRepository,
  UsersRepository,
} from "@role-manager/db";
import { Hono } from "hono";
import { z } from "zod";
import type { Auth } from "../auth";
import { limitByIp, requireUser, type Env } from "../http";
import { getRegistrationMode } from "../instance-settings";
import type { RateLimiter } from "../rate-limit";

export interface AccountDeps {
  auth: Auth;
  users: UsersRepository;
  settings: SettingsRepository;
  invitations: InvitationsRepository;
  publicUrl: string;
  trustProxy: TrustProxy;
  /** Per client address: registration and sign-in. */
  authLimiter: RateLimiter;
  /** Per account: failed sign-ins. */
  accountLimiter: RateLimiter;
}

const registerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.email().max(254),
  password: z.string().min(8).max(128),
  /** Token of a room invitation. With closed registration it is the pass to create an account. */
  invitation: z.string().min(1).max(200).optional(),
});

const signInSchema = z.object({ email: z.string().trim().min(1).max(254) });

/** One generic answer for every registration failure: it must not reveal whether an email exists. */
const registrationFailed = { error: "registration_failed" } as const;

export function accountRoutes(deps: AccountDeps) {
  const app = new Hono<Env>();
  const { auth, users, settings, invitations } = deps;

  // Registrations run one at a time: the "is registration allowed" check and the account
  // creation cannot interleave, so with closed registration only the very first account
  // is created without an invitation.
  let registering: Promise<unknown> = Promise.resolve();
  function serialized<T>(task: () => Promise<T>): Promise<T> {
    const run = registering.then(task, task);
    registering = run.catch(() => undefined);
    return run;
  }

  /** Public facts the sign-up and invitation pages need before there is a session. */
  app.get("/api/instance", async (c) =>
    c.json({
      registration: await getRegistrationMode(settings),
      hasUsers: (await users.count()) > 0,
      publicUrl: deps.publicUrl,
    }),
  );

  app.get("/api/me", requireUser(auth, users), (c) => {
    const { id, name, email, role } = c.get("user");
    return c.json({ id, name, email, role });
  });

  app.post(
    "/api/auth/sign-up/email",
    limitByIp(deps.authLimiter, deps.trustProxy),
    async (c) => {
      const body = await c.req.json().catch(() => undefined);
      const parsed = registerSchema.safeParse(body);
      if (!parsed.success) return c.json(registrationFailed, 400);
      const { name, email, password, invitation } = parsed.data;

      return serialized(async () => {
        const first = (await users.count()) === 0;
        if (!first && (await getRegistrationMode(settings)) === "invite") {
          const valid =
            invitation !== undefined &&
            (await invitations.preview(invitation)) !== undefined;
          if (!valid) return c.json({ error: "registration_closed" }, 403);
        }

        const response = await auth.api
          .signUpEmail({
            body: { name, email, password },
            headers: c.req.raw.headers,
            asResponse: true,
          })
          .catch(() => undefined);
        if (!response?.ok) return c.json(registrationFailed, 400);

        const created = (await response.clone().json()) as {
          user?: { id?: string };
        };
        let roomId: string | undefined;
        if (invitation !== undefined && created.user?.id) {
          const accepted = await invitations.accept(
            invitation,
            created.user.id,
          );
          if (accepted.ok) roomId = accepted.roomId;
        }

        const headers = new Headers({ "content-type": "application/json" });
        for (const cookie of response.headers.getSetCookie()) {
          headers.append("set-cookie", cookie);
        }
        return new Response(JSON.stringify({ ok: true, roomId }), {
          status: 200,
          headers,
        });
      });
    },
  );

  // Sign-in is Better Auth's, behind the per-address limit. Its error is the same for a wrong
  // password, an unknown email and a deactivated account.
  app.post(
    "/api/auth/sign-in/email",
    limitByIp(deps.authLimiter, deps.trustProxy),
    async (c): Promise<Response> => {
      // Only JSON: a body we cannot read would skip the limit of the account.
      const body = await c.req.raw
        .clone()
        .json()
        .catch(() => undefined);
      const email = signInSchema.safeParse(body).data?.email.toLowerCase();
      if (!email) return c.json({ error: "invalid_input" }, 400);
      // Counted before checking the password, so parallel attempts cannot slip through.
      // The answer is the same whether the account exists or not.
      if (!deps.accountLimiter.hit(email)) {
        return c.json({ error: "too_many_requests" }, 429);
      }
      const response = await auth.handler(c.req.raw);
      if (response.ok) deps.accountLimiter.reset(email);
      return response;
    },
  );

  return app;
}
