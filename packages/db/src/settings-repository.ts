import { eq } from "drizzle-orm";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import type { Database } from "bun:sqlite";
import { jsonValueSchema, type JsonValue } from "./json";
import * as schema from "./schema";
import { instanceSetting } from "./schema";

/** Asynchronous access to instance settings. Values are JSON, validated with Zod. */
export interface SettingsRepository {
  /** Returns the stored value, or `undefined` if the key does not exist. */
  get(key: string): Promise<JsonValue | undefined>;
  /** Creates or replaces the value for `key`. */
  set(key: string, value: JsonValue): Promise<void>;
  /** Closes the underlying connection. */
  close(): Promise<void>;
}

/** Internal: the Drizzle handle and the raw client are only known to this package. */
export function createSettingsRepository(
  client: Database,
  db: BunSQLiteDatabase<typeof schema>,
): SettingsRepository {
  return {
    async get(key) {
      const row = db
        .select()
        .from(instanceSetting)
        .where(eq(instanceSetting.key, key))
        .get();
      if (row === undefined) {
        return undefined;
      }
      return jsonValueSchema.parse(JSON.parse(row.value));
    },

    async set(key, value) {
      const json = JSON.stringify(jsonValueSchema.parse(value));
      const updatedAt = Date.now();
      db.insert(instanceSetting)
        .values({ key, value: json, updatedAt })
        .onConflictDoUpdate({
          target: instanceSetting.key,
          set: { value: json, updatedAt },
        })
        .run();
    },

    async close() {
      // `true` finalizes Drizzle's prepared statements so the file is released immediately (needed on Windows).
      client.close(true);
    },
  };
}
