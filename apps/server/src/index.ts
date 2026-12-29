import { websocket } from "@hono/bun";
import { openDatabaseHandle } from "@role-manager/db";
import { createApp } from "./app";
import { createAuth } from "./auth";
import { loadConfig } from "./config";

const config = loadConfig();
const { settings, auth: authDb } = openDatabaseHandle(config.databasePath);
const auth = createAuth(config, authDb);
const app = createApp({ settings, auth, config });

const server = Bun.serve({
  port: config.port,
  fetch: app.fetch,
  websocket,
});

console.log(`Role Manager listening on ${server.url}`);
