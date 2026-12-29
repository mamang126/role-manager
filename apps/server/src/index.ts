import { websocket } from "@hono/bun";
import { openDatabase } from "@role-manager/db";
import { createApp } from "./app";
import { loadConfig } from "./config";

const config = loadConfig();
const settings = openDatabase(config.databasePath);
const app = createApp({ settings, config });

const server = Bun.serve({
  port: config.port,
  fetch: app.fetch,
  websocket,
});

console.log(`Role Manager listening on ${server.url}`);
