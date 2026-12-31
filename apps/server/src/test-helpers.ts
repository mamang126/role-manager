import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabaseHandle } from "@role-manager/db";
import { createApp, type AppDeps } from "./app";
import { createAuth, type Auth } from "./auth";

export const ORIGIN = "http://localhost:3000";
export const PASSWORD = "correct-horse-battery";

export interface TestApp {
  app: ReturnType<typeof createApp>;
  handle: ReturnType<typeof openDatabaseHandle>;
  auth: Auth;
  /** Sends a request as `cookie` (or anonymous) with the page's `Origin`, like a browser. */
  call(
    cookie: string | undefined,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<Response>;
  /** Registers a user and returns their session cookie. */
  register(
    email: string,
    invitation?: string,
  ): Promise<{ res: Response; cookie: string; id?: string }>;
  signIn(email: string, password?: string): Promise<Response>;
  close(): Promise<void>;
}

/**
 * An app on an in-memory database. Rate limits are high unless the test overrides them.
 * `options` can give it a clock or a connection registry to look into.
 */
export function createTestApp(
  limits?: AppDeps["limits"],
  options: Pick<AppDeps, "clock" | "connections" | "presence" | "heartbeat"> & {
    giphyApiKey?: string;
  } = {},
): TestApp {
  const handle = openDatabaseHandle(":memory:");
  const config = {
    publicUrl: ORIGIN,
    webDistDir: "/nonexistent",
    dataDir: mkdtempSync(join(tmpdir(), "role-manager-test-")),
    betterAuthSecret: "test-secret-test-secret-test-secret-123",
    giphyApiKey: options.giphyApiKey,
  };
  const auth = createAuth(config, handle.auth, handle.users);
  const app = createApp({
    ...handle,
    auth,
    config,
    limits: {
      auth: { max: 1000 },
      account: { max: 1000 },
      invitations: { max: 1000 },
      pairingRequests: { max: 1000 },
      pairingAttemptsByIp: { max: 1000 },
      pairingAttemptsByUser: { max: 1000 },
      pairingLookupsAll: { max: 1000 },
      ...limits,
    },
    ...options,
  });

  const call: TestApp["call"] = (cookie, method, path, body) =>
    Promise.resolve(
      app.request(path, {
        method,
        headers: {
          origin: ORIGIN,
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
          ...(cookie ? { cookie } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      }),
    );

  return {
    app,
    handle,
    auth,
    call,
    async register(email, invitation) {
      const res = await call(undefined, "POST", "/api/auth/sign-up/email", {
        name: email.split("@")[0],
        email,
        password: PASSWORD,
        invitation,
      });
      const cookie = res.headers
        .getSetCookie()
        .map((c) => c.split(";")[0])
        .join("; ");
      const user = (await handle.users.list()).find((u) => u.email === email);
      return { res, cookie, id: user?.id };
    },
    signIn: (email, password = PASSWORD) =>
      call(undefined, "POST", "/api/auth/sign-in/email", { email, password }),
    close: () => {
      app.stop();
      return handle.settings.close();
    },
  };
}
