import { websocket } from "@hono/bun";
import { openDatabaseHandle } from "@role-manager/db";
import { MAX_MESSAGE_BYTES } from "@role-manager/protocol";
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
  // Bun refuses larger frames itself (1009) before buffering them; the app checks again.
  websocket: { ...websocket, maxPayloadLength: MAX_MESSAGE_BYTES },
});

console.log(`Role Manager listening on ${server.url}`);
