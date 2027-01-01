import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

const root = fileURLToPath(new URL("../..", import.meta.url));
// E2E_PORT lets two copies of the repository run the suite at the same time.
const port = Number(process.env.E2E_PORT ?? 3100);
// 127.0.0.1 avoids IPv6 `localhost` surprises on Windows. PUBLIC_URL must match this origin,
// because the server only accepts WebSocket upgrades from PUBLIC_URL.
const origin = `http://127.0.0.1:${port}`;
const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./e2e",
  testMatch: "*.e2e.ts",
  // The tests share one server and one database, and the later ones reuse the first account.
  fullyParallel: false,
  workers: 1,
  forbidOnly: ci,
  retries: ci ? 2 : 0,
  reporter: "list",
  use: {
    baseURL: origin,
    trace: "on-first-retry",
    // Local: the Google Chrome already installed on the machine (no download).
    // CI (Linux): the Chromium installed by `playwright install --with-deps chromium`.
    channel: ci ? undefined : "chrome",
  },
  projects: [{ name: "chromium" }],
  // Serves the compiled web (apps/web/dist) through the real server. Run `bun run e2e`
  // from the root, which builds the web first.
  webServer: {
    command: "bun apps/web/e2e/server.ts",
    cwd: root,
    url: `${origin}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      ...(process.env as Record<string, string>),
      PORT: String(port),
      PUBLIC_URL: origin,
      // Lets a test pick its own address with X-Forwarded-For: the sign-in limit is per
      // address and the suite already uses all of the 127.0.0.1 attempts (see z-map.e2e.ts).
      TRUST_PROXY: "true",
      // GIPHY is faked by the test that uses it: nothing is asked of the real one.
      GIPHY_API_KEY: "e2e-key",
      DATABASE_PATH: join(tmpdir(), `role-manager-e2e-${port}.db`),
      BETTER_AUTH_SECRET: "e2e-only-secret-e2e-only-secret-e2e-only",
    },
  },
});
