import { Database } from "bun:sqlite";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { fileURLToPath } from "node:url";
import * as schema from "./schema";
import {
  createSettingsRepository,
  type SettingsRepository,
} from "./settings-repository";

export type { JsonValue } from "./json";
export type { SettingsRepository } from "./settings-repository";

/** Migrations folder, resolved relative to this module so it works on Windows and Linux. */
const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

/**
 * What Better Auth needs, and nothing else. Better Auth's Drizzle adapter requires a
 * Drizzle instance plus the table definitions, so this is the one deliberate exception
 * to "Drizzle only behind repositories". It reuses the connection that `openDatabase`
 * opened (no second connection). Used only by `apps/server`'s auth setup.
 */
export interface AuthDatabase {
  db: BunSQLiteDatabase<typeof schema>;
  schema: {
    user: typeof schema.user;
    session: typeof schema.session;
    account: typeof schema.account;
    verification: typeof schema.verification;
  };
}

export interface DatabaseHandle {
  settings: SettingsRepository;
  auth: AuthDatabase;
}

/**
 * Opens (or creates) the SQLite database at `path`, applies pending migrations
 * and returns the repositories plus the handle Better Auth needs.
 * Use `":memory:"` for an in-memory database.
 */
export function openDatabaseHandle(path: string): DatabaseHandle {
  const client = new Database(path, { create: true });
  client.exec("PRAGMA journal_mode = WAL;");
  client.exec("PRAGMA foreign_keys = ON;");

  const db = drizzle({ client, schema });
  migrate(db, { migrationsFolder });

  return {
    settings: createSettingsRepository(client, db),
    auth: {
      db,
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    },
  };
}

/** Same as `openDatabaseHandle` but returns only the settings repository. */
export function openDatabase(path: string): SettingsRepository {
  return openDatabaseHandle(path).settings;
}
