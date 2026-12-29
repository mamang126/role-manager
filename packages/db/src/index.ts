import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { fileURLToPath } from "node:url";
import {
  createSettingsRepository,
  type SettingsRepository,
} from "./settings-repository";

export type { JsonValue } from "./json";
export type { SettingsRepository } from "./settings-repository";

/** Migrations folder, resolved relative to this module so it works on Windows and Linux. */
const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

/**
 * Opens (or creates) the SQLite database at `path`, applies pending migrations
 * and returns the settings repository. Use `":memory:"` for an in-memory database.
 */
export function openDatabase(path: string): SettingsRepository {
  const client = new Database(path, { create: true });
  client.exec("PRAGMA journal_mode = WAL;");
  client.exec("PRAGMA foreign_keys = ON;");

  const db = drizzle({ client });
  migrate(db, { migrationsFolder });

  return createSettingsRepository(client, db);
}
