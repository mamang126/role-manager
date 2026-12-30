import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema";
import { display, displayPairing } from "./schema";

export type PairingRecord = typeof displayPairing.$inferSelect;

/** What a screen is told about its own request. */
export type PairingStatus = "pending" | "confirmed" | "expired" | "revoked";

export interface NewPairing {
  codeHash: string;
  secretHash: string;
  /** Untrusted: it is cut here. */
  userAgent: string;
  now: number;
  ttlMs: number;
  /** The request this browser made before: it stops being valid. */
  replacesSecretHash?: string | undefined;
}

export type PairingAttempt =
  { ok: true; pairing: PairingRecord } | { ok: false };

export interface PairingClaim {
  status: PairingStatus;
  expiresAt: number;
  /** True only in the call that handed the credential over. */
  delivered: boolean;
}

export interface PairingsRepository {
  /** Returns `undefined` if another live request already has that code (try another). */
  create(input: NewPairing): Promise<PairingRecord | undefined>;
  /** The live request with that code: not expired, not confirmed, not invalidated. */
  findLiveByCode(
    codeHash: string,
    now: number,
  ): Promise<PairingRecord | undefined>;
  /**
   * Checks `codeHash` against one request. A code that does not match counts as a failure
   * and, at `maxFailures`, invalidates the request for good (a later correct code is no
   * use). With `confirm`, a matching code also confirms it for that room. Read and write
   * happen in one transaction.
   */
  attempt(input: {
    pairingId: string;
    codeHash: string;
    now: number;
    maxFailures: number;
    confirm?: { roomId: string; userId: string; label: string };
  }): Promise<PairingAttempt>;
  /**
   * The state of the request that owns `secretHash`. If it was confirmed and the credential
   * was not handed over yet, this call creates the display (with `credentialHash`) and marks
   * it delivered in the same transaction: the credential goes out once.
   */
  claim(input: {
    secretHash: string;
    credentialHash: string;
    now: number;
  }): Promise<PairingClaim | undefined>;
}

type Db = BunSQLiteDatabase<typeof schema>;

const MAX_USER_AGENT_LENGTH = 300;
/**
 * A confirmed request lives at least this long after the confirmation. The game master sees
 * "paired" at 4:59, but the screen polls a moment later: without it, the screen would be told
 * "expired" and never get its credential.
 */
const CLAIM_GRACE_MS = 60_000;
/** Requests that expired more than a day ago are deleted when a new one is made. */
const KEEP_EXPIRED_MS = 24 * 3_600_000;

export function createPairingsRepository(db: Db): PairingsRepository {
  return {
    async create(input) {
      return db.transaction((tx) => {
        if (input.replacesSecretHash) {
          tx.update(displayPairing)
            .set({ invalidatedAt: input.now })
            .where(
              and(
                eq(displayPairing.secretHash, input.replacesSecretHash),
                isNull(displayPairing.invalidatedAt),
                isNull(displayPairing.confirmedAt),
              ),
            )
            .run();
        }
        tx.delete(displayPairing)
          .where(lt(displayPairing.expiresAt, input.now - KEEP_EXPIRED_MS))
          .run();
        const taken = tx
          .select({ n: sql<number>`1` })
          .from(displayPairing)
          .where(
            and(
              eq(displayPairing.codeHash, input.codeHash),
              isNull(displayPairing.invalidatedAt),
              isNull(displayPairing.confirmedAt),
              gt(displayPairing.expiresAt, input.now),
            ),
          )
          .get();
        if (taken) return undefined;
        const row: PairingRecord = {
          id: crypto.randomUUID(),
          codeHash: input.codeHash,
          secretHash: input.secretHash,
          userAgent: input.userAgent.slice(0, MAX_USER_AGENT_LENGTH),
          createdAt: input.now,
          expiresAt: input.now + input.ttlMs,
          failedAttempts: 0,
          invalidatedAt: null,
          confirmedAt: null,
          confirmedBy: null,
          roomId: null,
          label: null,
          deliveredAt: null,
          displayId: null,
        };
        tx.insert(displayPairing).values(row).run();
        return row;
      });
    },

    async findLiveByCode(codeHash, now) {
      return db
        .select()
        .from(displayPairing)
        .where(
          and(
            eq(displayPairing.codeHash, codeHash),
            isNull(displayPairing.invalidatedAt),
            isNull(displayPairing.confirmedAt),
            gt(displayPairing.expiresAt, now),
          ),
        )
        .get();
    },

    async attempt({ pairingId, codeHash, now, maxFailures, confirm }) {
      return db.transaction((tx): PairingAttempt => {
        const row = tx
          .select()
          .from(displayPairing)
          .where(eq(displayPairing.id, pairingId))
          .get();
        if (
          !row ||
          row.invalidatedAt !== null ||
          row.confirmedAt !== null ||
          row.expiresAt <= now ||
          row.failedAttempts >= maxFailures
        ) {
          return { ok: false };
        }
        if (row.codeHash !== codeHash) {
          const failed = row.failedAttempts + 1;
          tx.update(displayPairing)
            .set({
              failedAttempts: failed,
              invalidatedAt: failed >= maxFailures ? now : null,
            })
            .where(eq(displayPairing.id, row.id))
            .run();
          return { ok: false };
        }
        if (!confirm) return { ok: true, pairing: row };
        const confirmed = tx
          .update(displayPairing)
          .set({
            confirmedAt: now,
            expiresAt: Math.max(row.expiresAt, now + CLAIM_GRACE_MS),
            confirmedBy: confirm.userId,
            roomId: confirm.roomId,
            label: confirm.label,
          })
          .where(
            and(
              eq(displayPairing.id, row.id),
              isNull(displayPairing.confirmedAt),
              isNull(displayPairing.invalidatedAt),
              gt(displayPairing.expiresAt, now),
            ),
          )
          .returning()
          .get();
        return confirmed ? { ok: true, pairing: confirmed } : { ok: false };
      });
    },

    async claim({ secretHash, credentialHash, now }) {
      return db.transaction((tx): PairingClaim | undefined => {
        const row = tx
          .select()
          .from(displayPairing)
          .where(eq(displayPairing.secretHash, secretHash))
          .get();
        if (!row) return undefined;
        const { expiresAt } = row;
        const result = (status: PairingStatus, delivered = false) => ({
          status,
          expiresAt,
          delivered,
        });
        if (row.invalidatedAt !== null) return result("revoked");
        if (row.deliveredAt !== null) {
          const paired = row.displayId
            ? tx
                .select({ revokedAt: display.revokedAt })
                .from(display)
                .where(eq(display.id, row.displayId))
                .get()
            : undefined;
          return !paired || paired.revokedAt !== null
            ? result("revoked")
            : result("confirmed");
        }
        if (row.expiresAt <= now) return result("expired");
        if (row.confirmedAt === null || row.roomId === null) {
          return result("pending");
        }
        const id = crypto.randomUUID();
        // One conditional UPDATE decides who gets the credential if two polls arrive together.
        const taken = tx
          .update(displayPairing)
          .set({ deliveredAt: now, displayId: null })
          .where(
            and(
              eq(displayPairing.id, row.id),
              isNull(displayPairing.deliveredAt),
            ),
          )
          .returning({ id: displayPairing.id })
          .all();
        if (taken.length === 0) return result("confirmed");
        tx.insert(display)
          .values({
            id,
            roomId: row.roomId,
            label: row.label ?? "",
            credentialHash,
            createdAt: now,
            lastSeenAt: null,
            revokedAt: null,
          })
          .run();
        tx.update(displayPairing)
          .set({ displayId: id })
          .where(eq(displayPairing.id, row.id))
          .run();
        return result("confirmed", true);
      });
    },
  };
}
