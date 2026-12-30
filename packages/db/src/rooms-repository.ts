import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { LastGmError, MemberExistsError } from "./errors";
import * as schema from "./schema";
import { character, room, roomMember, user } from "./schema";

export type RoomRole = "gm" | "player";

export interface RoomRecord {
  id: string;
  name: string;
  description: string;
  systemId: string;
  systemVersion: string;
  createdBy: string;
  /** Epoch ms, or `null` while the room is active. */
  archivedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface RoomWithRole extends RoomRecord {
  role: RoomRole;
}

export interface MemberRecord {
  userId: string;
  name: string;
  role: RoomRole;
  joinedAt: number;
}

export interface NewRoom {
  name: string;
  description?: string;
  systemId: string;
  systemVersion: string;
  createdBy: string;
}

/** Rooms and their members. Every change keeps the "at least one GM" invariant. */
export interface RoomsRepository {
  /** Creates the room and makes `createdBy` its game master, in one transaction. */
  create(input: NewRoom): Promise<RoomRecord>;
  get(id: string): Promise<RoomRecord | undefined>;
  /** Rooms the user belongs to, newest first, with the user's role. */
  listForUser(userId: string): Promise<RoomWithRole[]>;
  update(
    id: string,
    changes: { name?: string; description?: string },
  ): Promise<RoomRecord | undefined>;
  archive(id: string): Promise<RoomRecord | undefined>;
  getMemberRole(roomId: string, userId: string): Promise<RoomRole | undefined>;
  listMembers(roomId: string): Promise<MemberRecord[]>;
  /** Throws `MemberExistsError` if the user already belongs to the room. */
  addMember(roomId: string, userId: string, role: RoomRole): Promise<void>;
  /** Returns `false` if the user was not a member. Throws `LastGmError` for the only GM. */
  removeMember(roomId: string, userId: string): Promise<boolean>;
  /** Throws `LastGmError` when demoting the only GM. Returns `false` if not a member. */
  setRole(roomId: string, userId: string, role: RoomRole): Promise<boolean>;
  /**
   * Makes `toUserId` the GM and `fromUserId` a player, atomically.
   * Returns `false` if `fromUserId` is not a GM or `toUserId` is not a member.
   */
  transferGm(
    roomId: string,
    fromUserId: string,
    toUserId: string,
  ): Promise<boolean>;
}

type Db = BunSQLiteDatabase<typeof schema>;

export function createRoomsRepository(db: Db): RoomsRepository {
  // Drizzle's SQLite driver is synchronous: everything inside `db.transaction` runs without
  // yielding, so concurrent callers cannot interleave between a check and its write.
  const gmCount = (tx: Pick<Db, "select">, roomId: string) =>
    tx
      .select({ n: sql<number>`count(*)` })
      .from(roomMember)
      .where(and(eq(roomMember.roomId, roomId), eq(roomMember.role, "gm")))
      .get()?.n ?? 0;

  return {
    async create(input) {
      const now = Date.now();
      const record: RoomRecord = {
        id: crypto.randomUUID(),
        name: input.name,
        description: input.description ?? "",
        systemId: input.systemId,
        systemVersion: input.systemVersion,
        createdBy: input.createdBy,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      db.transaction((tx) => {
        tx.insert(room).values(record).run();
        tx.insert(roomMember)
          .values({
            roomId: record.id,
            userId: input.createdBy,
            role: "gm",
            joinedAt: now,
          })
          .run();
      });
      return record;
    },

    async get(id) {
      return db.select().from(room).where(eq(room.id, id)).get();
    },

    async listForUser(userId) {
      const rows = db
        .select({ room, role: roomMember.role })
        .from(roomMember)
        .innerJoin(room, eq(room.id, roomMember.roomId))
        .where(eq(roomMember.userId, userId))
        .orderBy(desc(room.createdAt))
        .all();
      return rows.map((r) => ({ ...r.room, role: r.role as RoomRole }));
    },

    async update(id, changes) {
      const set: Partial<RoomRecord> = { updatedAt: Date.now() };
      if (changes.name !== undefined) set.name = changes.name;
      if (changes.description !== undefined)
        set.description = changes.description;
      return db.update(room).set(set).where(eq(room.id, id)).returning().get();
    },

    async archive(id) {
      const now = Date.now();
      return db
        .update(room)
        .set({ archivedAt: now, updatedAt: now })
        .where(eq(room.id, id))
        .returning()
        .get();
    },

    async getMemberRole(roomId, userId) {
      const row = db
        .select({ role: roomMember.role })
        .from(roomMember)
        .where(
          and(eq(roomMember.roomId, roomId), eq(roomMember.userId, userId)),
        )
        .get();
      return row?.role as RoomRole | undefined;
    },

    async listMembers(roomId) {
      const rows = db
        .select({
          userId: roomMember.userId,
          name: user.name,
          role: roomMember.role,
          joinedAt: roomMember.joinedAt,
        })
        .from(roomMember)
        .innerJoin(user, eq(user.id, roomMember.userId))
        .where(eq(roomMember.roomId, roomId))
        .orderBy(asc(roomMember.joinedAt), asc(user.name))
        .all();
      return rows.map((r) => ({ ...r, role: r.role as RoomRole }));
    },

    async addMember(roomId, userId, role) {
      db.transaction((tx) => {
        const exists = tx
          .select({ n: sql<number>`1` })
          .from(roomMember)
          .where(
            and(eq(roomMember.roomId, roomId), eq(roomMember.userId, userId)),
          )
          .get();
        if (exists) throw new MemberExistsError();
        tx.insert(roomMember)
          .values({ roomId, userId, role, joinedAt: Date.now() })
          .run();
      });
    },

    async removeMember(roomId, userId) {
      return db.transaction((tx) => {
        const current = tx
          .select({ role: roomMember.role })
          .from(roomMember)
          .where(
            and(eq(roomMember.roomId, roomId), eq(roomMember.userId, userId)),
          )
          .get();
        if (!current) return false;
        if (current.role === "gm" && gmCount(tx, roomId) <= 1) {
          throw new LastGmError();
        }
        tx.delete(roomMember)
          .where(
            and(eq(roomMember.roomId, roomId), eq(roomMember.userId, userId)),
          )
          .run();
        // Their characters leave the room with them; the sheets stay theirs.
        tx.update(character)
          // A new revision: what was read before leaving can no longer be written.
          .set({ roomId: null, revision: sql`${character.revision} + 1` })
          .where(
            and(eq(character.roomId, roomId), eq(character.ownerId, userId)),
          )
          .run();
        return true;
      });
    },

    async setRole(roomId, userId, role) {
      return db.transaction((tx) => {
        const current = tx
          .select({ role: roomMember.role })
          .from(roomMember)
          .where(
            and(eq(roomMember.roomId, roomId), eq(roomMember.userId, userId)),
          )
          .get();
        if (!current) return false;
        if (
          current.role === "gm" &&
          role !== "gm" &&
          gmCount(tx, roomId) <= 1
        ) {
          throw new LastGmError();
        }
        tx.update(roomMember)
          .set({ role })
          .where(
            and(eq(roomMember.roomId, roomId), eq(roomMember.userId, userId)),
          )
          .run();
        return true;
      });
    },

    async transferGm(roomId, fromUserId, toUserId) {
      if (fromUserId === toUserId) return false;
      return db.transaction((tx) => {
        const roleOf = (userId: string) =>
          tx
            .select({ role: roomMember.role })
            .from(roomMember)
            .where(
              and(eq(roomMember.roomId, roomId), eq(roomMember.userId, userId)),
            )
            .get()?.role;
        if (roleOf(fromUserId) !== "gm" || roleOf(toUserId) === undefined) {
          return false;
        }
        const setRole = (userId: string, role: RoomRole) =>
          tx
            .update(roomMember)
            .set({ role })
            .where(
              and(eq(roomMember.roomId, roomId), eq(roomMember.userId, userId)),
            )
            .run();
        // Promote first, so the room never has zero GMs, not even inside the transaction.
        setRole(toUserId, "gm");
        setRole(fromUserId, "player");
        return true;
      });
    },
  };
}
