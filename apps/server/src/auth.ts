import type { AuthDatabase, UsersRepository } from "@role-manager/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import type { ServerConfig } from "./config";

/** Same text Better Auth uses for a wrong password, so a deactivated account looks like any other failure. */
export const INVALID_CREDENTIALS = "Invalid email or password";

/**
 * Better Auth with email and password. Tables live in `packages/db` and are migrated
 * by its drizzle-kit migrations; the adapter reuses the connection opened there.
 * The session is a cookie (`better-auth.session_token`) on the instance origin.
 *
 * - `role` and `active` are columns of `user`; clients cannot set them (`input: false`).
 * - A deactivated user cannot open a session, even with the right password.
 * - Better Auth's own rate limit is not used: ours (`rate-limit.ts`) covers sign-in,
 *   registration and invitations and works the same in tests and behind a proxy.
 */
export function createAuth(
  config: Pick<ServerConfig, "publicUrl" | "betterAuthSecret">,
  { db, schema }: AuthDatabase,
  users: UsersRepository,
) {
  return betterAuth({
    baseURL: new URL(config.publicUrl).origin,
    secret: config.betterAuthSecret,
    trustedOrigins: [new URL(config.publicUrl).origin],
    database: drizzleAdapter(db, { provider: "sqlite", schema }),
    emailAndPassword: { enabled: true },
    user: {
      additionalFields: {
        role: { type: "string", defaultValue: "user", input: false },
        active: { type: "boolean", defaultValue: true, input: false },
      },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const owner = await users.get(session.userId);
            if (!owner?.active) {
              throw new APIError("UNAUTHORIZED", {
                message: INVALID_CREDENTIALS,
                code: "INVALID_EMAIL_OR_PASSWORD",
              });
            }
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
