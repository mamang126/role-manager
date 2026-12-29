// Development entry point: fills in local defaults, then starts the real server.
// The web is served by Vite on 5173, so the WebSocket origin check must accept it.
import { mkdirSync } from "node:fs";

process.env.PORT ??= "3000";
process.env.DATABASE_PATH ??= "./data/dev.db";
process.env.PUBLIC_URL ??= "http://localhost:5173";
process.env.LAB_ENABLED ??= "true";
process.env.BETTER_AUTH_SECRET ??= "dev-only-secret-dev-only-secret-dev-only";

mkdirSync("./data", { recursive: true });
await import("./index");
