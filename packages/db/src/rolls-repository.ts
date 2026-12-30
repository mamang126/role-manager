import { and, desc, eq, sql } from "drizzle-orm";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { jsonValueSchema, type JsonValue } from "./json";
import type * as schema from "./schema";
import { roll, user } from "./schema";

export interface RollRecord {
  id: string;
  roomId: string;
  userId: string;
  userName: string;
  characterId: string | null;
  hidden: boolean;
  /** For a hidden roll: whether it has been shown to the table. */
  revealed: boolean;
  data: JsonValue;
  createdAt: number;
}

export interface NewRoll {
  roomId: string;
  userId: string;
  characterId?: string | null;
  hidden: boolean;
  /** Chosen by the client: repeating it returns the same roll instead of a new one. */
  requestId: string;
  data: unknown;
}

export interface RollsRepository {
  /** `created` is false when the request had already been served. */
  add(input: NewRoll): Promise<{ roll: RollRecord; created: boolean }>;
  findByRequest(
    userId: string,
    requestId: string,
  ): Promise<RollRecord | undefined>;
  get(id: string): Promise<RollRecord | undefined>;
  /** Newest first. Hidden rolls are left out unless asked for. */
  list(
    roomId: string,
    options: { includeHidden: boolean; limit?: number },
  ): Promise<RollRecord[]>;
  markRevealed(id: string): Promise<void>;
}

type Db = BunSQLiteDatabase<typeof schema>;

export function createRollsRepository(db: Db): RollsRepository {
  const select = (tx: Pick<Db, "select">) =>
    tx
      .select({ row: roll, userName: user.name })
      .from(roll)
      .innerJoin(user, eq(user.id, roll.userId));

  const toRecord = ({
    row,
    userName,
  }: {
    row: typeof roll.$inferSelect;
    userName: string;
  }): RollRecord => ({
    id: row.id,
    roomId: row.roomId,
    userId: row.userId,
    userName,
    characterId: row.characterId,
    hidden: row.hidden,
    revealed: row.revealed,
    data: jsonValueSchema.parse(JSON.parse(row.data)),
    createdAt: row.createdAt,
  });

  const byRequest = (
    tx: Pick<Db, "select">,
    userId: string,
    requestId: string,
  ) => {
    const found = select(tx)
      .where(and(eq(roll.userId, userId), eq(roll.requestId, requestId)))
      .get();
    return found && toRecord(found);
  };

  return {
    async add(input) {
      return db.transaction((tx) => {
        const existing = byRequest(tx, input.userId, input.requestId);
        if (existing) return { roll: existing, created: false };
        const id = crypto.randomUUID();
        tx.insert(roll)
          .values({
            id,
            roomId: input.roomId,
            userId: input.userId,
            characterId: input.characterId ?? null,
            hidden: input.hidden,
            requestId: input.requestId,
            data: JSON.stringify(jsonValueSchema.parse(input.data)),
            createdAt: Date.now(),
          })
          .run();
        const stored = byRequest(tx, input.userId, input.requestId)!;
        return { roll: stored, created: true };
      });
    },

    async findByRequest(userId, requestId) {
      return byRequest(db, userId, requestId);
    },

    async get(id) {
      const found = select(db).where(eq(roll.id, id)).get();
      return found && toRecord(found);
    },

    async list(roomId, { includeHidden, limit = 50 }) {
      return select(db)
        .where(
          and(
            eq(roll.roomId, roomId),
            includeHidden ? undefined : eq(roll.hidden, false),
          ),
        )
        .orderBy(desc(roll.createdAt), desc(sql`${roll}.rowid`))
        .limit(limit)
        .all()
        .map(toRecord);
    },

    async markRevealed(id) {
      db.update(roll).set({ revealed: true }).where(eq(roll.id, id)).run();
    },
  };
}
