import { and, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema";
import { invitation, room, roomMember } from "./schema";

export interface InvitationRecord {
  id: string;
  roomId: string;
  createdBy: string;
  expiresAt: number;
  maxUses: number;
  uses: number;
  revokedAt: number | null;
  createdAt: number;
}

export interface NewInvitation {
  roomId: string;
  createdBy: string;
  expiresAt: number;
  maxUses: number;
}

export type InvitationRejection =
  "not_found" | "expired" | "revoked" | "exhausted" | "room_archived";

export type AcceptResult =
  | { ok: true; roomId: string; joined: boolean }
  | { ok: false; reason: InvitationRejection };

export interface InvitationPreview {
  roomId: string;
  roomName: string;
}

/** Invitations to a room. The token is only known when it is created: just its hash is stored. */
export interface InvitationsRepository {
  /** Returns the record and the plain token, which cannot be recovered later. */
  create(
    input: NewInvitation,
  ): Promise<{ invitation: InvitationRecord; token: string }>;
  listForRoom(roomId: string): Promise<InvitationRecord[]>;
  /** Returns `false` if the invitation does not belong to the room. */
  revoke(roomId: string, invitationId: string): Promise<boolean>;
  /** The room behind a token that can still be used, or `undefined` for any other case. */
  preview(token: string, now?: number): Promise<InvitationPreview | undefined>;
  /**
   * Adds `userId` as a player. Atomic: only one of several simultaneous users takes the last
   * use. Someone who already belongs to the room does not duplicate nor spend a use.
   */
  accept(token: string, userId: string, now?: number): Promise<AcceptResult>;
}

/** SHA-256 in hex. Tokens are random 256-bit values, so a fast hash is enough. */
export function hashToken(token: string): string {
  return new Bun.CryptoHasher("sha256").update(token).digest("hex");
}

type Db = BunSQLiteDatabase<typeof schema>;

export function createInvitationsRepository(db: Db): InvitationsRepository {
  const findByToken = (tx: Pick<Db, "select">, token: string) =>
    tx
      .select({
        invitation,
        roomName: room.name,
        roomArchivedAt: room.archivedAt,
      })
      .from(invitation)
      .innerJoin(room, eq(room.id, invitation.roomId))
      .where(eq(invitation.tokenHash, hashToken(token)))
      .get();

  function rejection(
    row: NonNullable<ReturnType<typeof findByToken>>,
    now: number,
  ): InvitationRejection | undefined {
    if (row.roomArchivedAt !== null) return "room_archived";
    if (row.invitation.revokedAt !== null) return "revoked";
    if (row.invitation.expiresAt <= now) return "expired";
    if (row.invitation.uses >= row.invitation.maxUses) return "exhausted";
    return undefined;
  }

  return {
    async create(input) {
      const token = Buffer.from(
        crypto.getRandomValues(new Uint8Array(32)),
      ).toString("base64url");
      const record: InvitationRecord = {
        id: crypto.randomUUID(),
        roomId: input.roomId,
        createdBy: input.createdBy,
        expiresAt: input.expiresAt,
        maxUses: input.maxUses,
        uses: 0,
        revokedAt: null,
        createdAt: Date.now(),
      };
      db.insert(invitation)
        .values({ ...record, tokenHash: hashToken(token) })
        .run();
      return { invitation: record, token };
    },

    async listForRoom(roomId) {
      return db
        .select({
          id: invitation.id,
          roomId: invitation.roomId,
          createdBy: invitation.createdBy,
          expiresAt: invitation.expiresAt,
          maxUses: invitation.maxUses,
          uses: invitation.uses,
          revokedAt: invitation.revokedAt,
          createdAt: invitation.createdAt,
        })
        .from(invitation)
        .where(eq(invitation.roomId, roomId))
        .orderBy(desc(invitation.createdAt))
        .all();
    },

    async revoke(roomId, invitationId) {
      const result = db
        .update(invitation)
        .set({ revokedAt: Date.now() })
        .where(
          and(
            eq(invitation.id, invitationId),
            eq(invitation.roomId, roomId),
            isNull(invitation.revokedAt),
          ),
        )
        .returning({ id: invitation.id })
        .all();
      if (result.length > 0) return true;
      // Revoking twice is not an error, but another room's invitation does not exist here.
      return (
        db
          .select({ n: sql<number>`1` })
          .from(invitation)
          .where(
            and(eq(invitation.id, invitationId), eq(invitation.roomId, roomId)),
          )
          .get() !== undefined
      );
    },

    async preview(token, now = Date.now()) {
      const row = findByToken(db, token);
      if (!row || rejection(row, now)) return undefined;
      return { roomId: row.invitation.roomId, roomName: row.roomName };
    },

    async accept(token, userId, now = Date.now()) {
      return db.transaction((tx): AcceptResult => {
        const row = findByToken(tx, token);
        if (!row) return { ok: false, reason: "not_found" };
        const roomId = row.invitation.roomId;
        const already = tx
          .select({ n: sql<number>`1` })
          .from(roomMember)
          .where(
            and(eq(roomMember.roomId, roomId), eq(roomMember.userId, userId)),
          )
          .get();
        if (already) return { ok: true, roomId, joined: false };
        const reason = rejection(row, now);
        if (reason) return { ok: false, reason };
        // One conditional UPDATE decides who gets the last use.
        const spent = tx
          .update(invitation)
          .set({ uses: sql`${invitation.uses} + 1` })
          .where(
            and(
              eq(invitation.id, row.invitation.id),
              lt(invitation.uses, invitation.maxUses),
              isNull(invitation.revokedAt),
              gt(invitation.expiresAt, now),
            ),
          )
          .returning({ id: invitation.id })
          .all();
        if (spent.length !== 1) return { ok: false, reason: "exhausted" };
        tx.insert(roomMember)
          .values({ roomId, userId, role: "player", joinedAt: now })
          .run();
        return { ok: true, roomId, joined: true };
      });
    },
  };
}
