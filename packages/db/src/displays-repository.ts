import { and, desc, eq, isNull } from "drizzle-orm";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { z } from "zod";
import * as schema from "./schema";
import { display } from "./schema";

const newDisplaySchema = z.object({
  roomId: z.string().min(1),
  label: z.string().trim().min(1).max(100),
  /** A hash of the credential. The credential itself is never stored. */
  credentialHash: z.string().min(1).max(256),
});

export type NewDisplay = z.input<typeof newDisplaySchema>;
export type DisplayRecord = typeof display.$inferSelect;

export interface DisplaysRepository {
  create(input: NewDisplay): Promise<DisplayRecord>;
  get(id: string): Promise<DisplayRecord | undefined>;
  getByCredentialHash(hash: string): Promise<DisplayRecord | undefined>;
  /** Newest first, revoked ones included. */
  listByRoom(roomId: string): Promise<DisplayRecord[]>;
  touch(id: string): Promise<void>;
  /** Returns false if it was already revoked or does not exist. */
  revoke(id: string): Promise<boolean>;
}

type Db = BunSQLiteDatabase<typeof schema>;

export function createDisplaysRepository(db: Db): DisplaysRepository {
  return {
    async create(input) {
      const fields = newDisplaySchema.parse(input);
      const row: DisplayRecord = {
        id: crypto.randomUUID(),
        ...fields,
        createdAt: Date.now(),
        lastSeenAt: null,
        revokedAt: null,
      };
      db.insert(display).values(row).run();
      return row;
    },
    async get(id) {
      return db.select().from(display).where(eq(display.id, id)).get();
    },
    async getByCredentialHash(hash) {
      return db
        .select()
        .from(display)
        .where(eq(display.credentialHash, hash))
        .get();
    },
    async listByRoom(roomId) {
      return db
        .select()
        .from(display)
        .where(eq(display.roomId, roomId))
        .orderBy(desc(display.createdAt))
        .all();
    },
    async touch(id) {
      db.update(display)
        .set({ lastSeenAt: Date.now() })
        .where(eq(display.id, id))
        .run();
    },
    async revoke(id) {
      const rows = db
        .update(display)
        .set({ revokedAt: Date.now() })
        .where(and(eq(display.id, id), isNull(display.revokedAt)))
        .returning({ id: display.id })
        .all();
      return rows.length > 0;
    },
  };
}
