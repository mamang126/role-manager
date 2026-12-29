import { and, asc, eq, sql } from "drizzle-orm";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { LastAdminError } from "./errors";
import * as schema from "./schema";
import { session, user } from "./schema";

export type InstanceRole = "admin" | "user";

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  role: InstanceRole;
  active: boolean;
  createdAt: number;
}

export interface UsersRepository {
  count(): Promise<number>;
  list(): Promise<UserRecord[]>;
  get(id: string): Promise<UserRecord | undefined>;
  /**
   * Deactivates or reactivates a user and, when deactivating, deletes their sessions.
   * Throws `LastAdminError` if it would leave no active administrator.
   * Returns `false` if the user does not exist.
   */
  setActive(id: string, active: boolean): Promise<boolean>;
  /** Deletes every session of the user. */
  revokeSessions(userId: string): Promise<void>;
}

type Db = BunSQLiteDatabase<typeof schema>;

const columns = {
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  active: user.active,
  createdAt: user.createdAt,
};

function toRecord(row: {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
  createdAt: Date;
}): UserRecord {
  return {
    ...row,
    role: row.role === "admin" ? "admin" : "user",
    createdAt: row.createdAt.getTime(),
  };
}

export function createUsersRepository(db: Db): UsersRepository {
  return {
    async count() {
      return (
        db
          .select({ n: sql<number>`count(*)` })
          .from(user)
          .get()?.n ?? 0
      );
    },

    async list() {
      return db
        .select(columns)
        .from(user)
        .orderBy(asc(user.createdAt), asc(user.email))
        .all()
        .map(toRecord);
    },

    async get(id) {
      const row = db.select(columns).from(user).where(eq(user.id, id)).get();
      return row ? toRecord(row) : undefined;
    },

    async setActive(id, active) {
      return db.transaction((tx) => {
        const current = tx
          .select({ role: user.role, active: user.active })
          .from(user)
          .where(eq(user.id, id))
          .get();
        if (!current) return false;
        if (!active && current.role === "admin" && current.active) {
          const others =
            tx
              .select({ n: sql<number>`count(*)` })
              .from(user)
              .where(and(eq(user.role, "admin"), eq(user.active, true)))
              .get()?.n ?? 0;
          if (others <= 1) throw new LastAdminError();
        }
        tx.update(user).set({ active }).where(eq(user.id, id)).run();
        if (!active) tx.delete(session).where(eq(session.userId, id)).run();
        return true;
      });
    },

    async revokeSessions(userId) {
      db.delete(session).where(eq(session.userId, userId)).run();
    },
  };
}
