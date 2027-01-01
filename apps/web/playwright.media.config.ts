import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// The captures of the README (`bun run media`): the same server as the end-to-end tests, on
// a port of its own so both can run at once.
const port = 3190;
const origin = `http://127.0.0.1:${port}`;
const server = base.webServer as Exclude<typeof base.webServer, unknown[]>;

export default defineConfig({
  ...base,
  testDir: "./media",
  testMatch: "*.media.ts",
  retries: 0,
  timeout: 600_000,
  use: {
    ...base.use,
    actionTimeout: 20_000,
    baseURL: origin,
    colorScheme: "dark",
    locale: "es-ES",
    // Without this a headless Chrome may refuse the 3D dice.
    launchOptions: { args: ["--enable-gpu", "--ignore-gpu-blocklist"] },
  },
  webServer: {
    ...server!,
    url: `${origin}/api/health`,
    env: {
      ...server!.env,
      PORT: String(port),
      PUBLIC_URL: origin,
      DATABASE_PATH: join(tmpdir(), "tapete-media.db"),
    },
  },
});
