import { websocket } from "@hono/bun";
import { openDatabaseHandle } from "@role-manager/db";
import { createApp } from "./app";
import { createAuth } from "./auth";
import { loadConfig } from "./config";

const config = loadConfig();
const { auth: authDb, ...repositories } = openDatabaseHandle(
  config.databasePath,
);
const auth = createAuth(config, authDb, repositories.users);
const app = createApp({ ...repositories, auth, config });

const server = Bun.serve({
  port: config.port,
  fetch: app.fetch,
  websocket,
});

console.log(`Role Manager listening on ${server.url}`);
