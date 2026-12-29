// Starts the real server on a fresh database for the end-to-end tests: each run begins
// with no users, so the first one registered is the administrator.
import { rmSync } from "node:fs";

const path = process.env.DATABASE_PATH;
if (!path) throw new Error("DATABASE_PATH is required");
for (const suffix of ["", "-wal", "-shm"]) {
  rmSync(`${path}${suffix}`, { force: true });
}
await import("../../server/src/index");
