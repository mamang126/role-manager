import { eq } from "drizzle-orm";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { jsonValueSchema, type JsonValue } from "./json";
import type * as schema from "./schema";
import { combat } from "./schema";

/** The combat of a room, if there is one. The server validates what is in it. */
export interface CombatRepository {
  get(roomId: string): Promise<JsonValue | undefined>;
  /**
   * Reads, changes and writes in one transaction, so two changes cannot overwrite each
   * other. `change` must not await anything; `null` ends the combat.
   */
  update<T>(
    roomId: string,
    change: (data: JsonValue | undefined) => {
      data: unknown;
      result: T;
    },
  ): Promise<T>;
}

type Db = BunSQLiteDatabase<typeof schema>;

export function createCombatRepository(db: Db): CombatRepository {
  const read = (tx: Pick<Db, "select">, roomId: string) => {
    const row = tx.select().from(combat).where(eq(combat.roomId, roomId)).get();
    return row && jsonValueSchema.parse(JSON.parse(row.data));
  };

  return {
    async get(roomId) {
      return read(db, roomId);
    },

    async update(roomId, change) {
      return db.transaction(
        (tx) => {
          const { data, result } = change(read(tx, roomId));
          if (data === null) {
            tx.delete(combat).where(eq(combat.roomId, roomId)).run();
          } else {
            const row = {
              data: JSON.stringify(jsonValueSchema.parse(data)),
              updatedAt: Date.now(),
            };
            tx.insert(combat)
              .values({ roomId, ...row })
              .onConflictDoUpdate({ target: combat.roomId, set: row })
              .run();
          }
          return result;
        },
        // The write lock is taken before reading.
        { behavior: "immediate" },
      );
    },
  };
}
