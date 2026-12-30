import { desc, eq } from "drizzle-orm";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { jsonValueSchema, type JsonValue } from "./json";
import * as schema from "./schema";
import { character, characterChange } from "./schema";

export type CharacterStatus = "draft" | "ready";

export interface CharacterRecord {
  id: string;
  ownerId: string;
  roomId: string | null;
  systemId: string;
  schemaVersion: number;
  status: CharacterStatus;
  data: JsonValue;
  revision: number;
  createdAt: number;
  updatedAt: number;
}

export interface NewCharacter {
  ownerId: string;
  systemId: string;
  schemaVersion: number;
  status?: CharacterStatus;
  data: JsonValue;
  roomId?: string | null;
}

export interface CharacterChanges {
  data?: JsonValue;
  schemaVersion?: number;
  status?: CharacterStatus;
  roomId?: string | null;
}

export interface ChangeRecord {
  userId: string;
  kind: string;
  revision: number;
  undone: boolean;
  createdAt: number;
}

export type UpdateResult =
  | { ok: true; character: CharacterRecord }
  | {
      ok: false;
      reason: "not_found" | "conflict" | "nothing_to_undo" | "forbidden";
    };

export interface CharactersRepository {
  create(input: NewCharacter): Promise<CharacterRecord>;
  get(id: string): Promise<CharacterRecord | undefined>;
  /** Newest first. */
  listByOwner(userId: string): Promise<CharacterRecord[]>;
  listByRoom(roomId: string): Promise<CharacterRecord[]>;
  /**
   * Writes only if `revision` is still the stored one, and logs who did it with the data
   * it replaced, in the same transaction.
   */
  update(
    id: string,
    revision: number,
    changes: CharacterChanges,
    by: { userId: string; kind: string },
  ): Promise<UpdateResult>;
  /**
   * Puts back what the last change replaced, if `revision` is still the stored one. Someone
   * else's change is only undone when `canUndoAnyChange` is true (D-65); otherwise `forbidden`.
   */
  undo(
    id: string,
    revision: number,
    userId: string,
    canUndoAnyChange: boolean,
  ): Promise<UpdateResult>;
  /** Newest first. */
  listChanges(id: string): Promise<ChangeRecord[]>;
  delete(id: string): Promise<boolean>;
}

type Db = BunSQLiteDatabase<typeof schema>;
type Row = typeof character.$inferSelect;

function toRecord(row: Row): CharacterRecord {
  return {
    ...row,
    status: row.status === "ready" ? "ready" : "draft",
    data: jsonValueSchema.parse(JSON.parse(row.data)),
  };
}

export function createCharactersRepository(db: Db): CharactersRepository {
  const find = (tx: Pick<Db, "select">, id: string) =>
    tx.select().from(character).where(eq(character.id, id)).get();

  return {
    async create(input) {
      const now = Date.now();
      const row: Row = {
        id: crypto.randomUUID(),
        ownerId: input.ownerId,
        roomId: input.roomId ?? null,
        systemId: input.systemId,
        schemaVersion: input.schemaVersion,
        status: input.status ?? "draft",
        data: JSON.stringify(jsonValueSchema.parse(input.data)),
        revision: 1,
        createdAt: now,
        updatedAt: now,
      };
      db.insert(character).values(row).run();
      return toRecord(row);
    },

    async get(id) {
      const row = find(db, id);
      return row ? toRecord(row) : undefined;
    },

    async listByOwner(userId) {
      return db
        .select()
        .from(character)
        .where(eq(character.ownerId, userId))
        .orderBy(desc(character.createdAt))
        .all()
        .map(toRecord);
    },

    async listByRoom(roomId) {
      return db
        .select()
        .from(character)
        .where(eq(character.roomId, roomId))
        .orderBy(desc(character.createdAt))
        .all()
        .map(toRecord);
    },

    async update(id, revision, changes, by) {
      const data =
        changes.data === undefined
          ? undefined
          : JSON.stringify(jsonValueSchema.parse(changes.data));
      return db.transaction((tx): UpdateResult => {
        const current = find(tx, id);
        if (!current) return { ok: false, reason: "not_found" };
        if (current.revision !== revision) {
          return { ok: false, reason: "conflict" };
        }
        const now = Date.now();
        const next: Row = {
          ...current,
          data: data ?? current.data,
          schemaVersion: changes.schemaVersion ?? current.schemaVersion,
          status: changes.status ?? current.status,
          roomId:
            changes.roomId === undefined ? current.roomId : changes.roomId,
          revision: current.revision + 1,
          updatedAt: now,
        };
        tx.update(character).set(next).where(eq(character.id, id)).run();
        tx.insert(characterChange)
          .values({
            characterId: id,
            userId: by.userId,
            kind: by.kind,
            previousData: current.data,
            revision: next.revision,
            createdAt: now,
          })
          .run();
        return { ok: true, character: toRecord(next) };
      });
    },

    async undo(id, revision, userId, canUndoAnyChange) {
      return db.transaction((tx): UpdateResult => {
        const current = find(tx, id);
        if (!current) return { ok: false, reason: "not_found" };
        if (current.revision !== revision) {
          return { ok: false, reason: "conflict" };
        }
        const last = tx
          .select()
          .from(characterChange)
          .where(eq(characterChange.characterId, id))
          .orderBy(desc(characterChange.id))
          .get();
        // Only one step, and only a change made while playing.
        if (!last || last.kind !== "play") {
          return { ok: false, reason: "nothing_to_undo" };
        }
        if (last.userId !== userId && !canUndoAnyChange) {
          return { ok: false, reason: "forbidden" };
        }
        const now = Date.now();
        const next: Row = {
          ...current,
          data: last.previousData,
          revision: current.revision + 1,
          updatedAt: now,
        };
        tx.update(character).set(next).where(eq(character.id, id)).run();
        tx.update(characterChange)
          .set({ undone: true })
          .where(eq(characterChange.id, last.id))
          .run();
        // The undo itself is logged, but it is not something to undo again.
        tx.insert(characterChange)
          .values({
            characterId: id,
            userId,
            kind: "undo",
            previousData: current.data,
            revision: next.revision,
            createdAt: now,
          })
          .run();
        return { ok: true, character: toRecord(next) };
      });
    },

    async listChanges(id) {
      return db
        .select()
        .from(characterChange)
        .where(eq(characterChange.characterId, id))
        .orderBy(desc(characterChange.id))
        .all()
        .map((c) => ({
          userId: c.userId,
          kind: c.kind,
          revision: c.revision,
          undone: c.undone,
          createdAt: c.createdAt,
        }));
    },

    async delete(id) {
      const gone = db
        .delete(character)
        .where(eq(character.id, id))
        .returning({ id: character.id })
        .all();
      return gone.length > 0;
    },
  };
}
