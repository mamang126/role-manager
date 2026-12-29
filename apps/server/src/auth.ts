import type { AuthDatabase } from "@role-manager/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { ServerConfig } from "./config";

/**
 * Better Auth with email and password. Tables live in `packages/db` and are migrated
 * by its drizzle-kit migrations; the adapter reuses the connection opened there.
 * The session is a cookie (`better-auth.session_token`) on the instance origin.
 */
export function createAuth(
  config: Pick<ServerConfig, "publicUrl" | "betterAuthSecret">,
  { db, schema }: AuthDatabase,
) {
  return betterAuth({
    baseURL: new URL(config.publicUrl).origin,
    secret: config.betterAuthSecret,
    trustedOrigins: [new URL(config.publicUrl).origin],
    database: drizzleAdapter(db, { provider: "sqlite", schema }),
    emailAndPassword: { enabled: true },
  });
}

export type Auth = ReturnType<typeof createAuth>;
