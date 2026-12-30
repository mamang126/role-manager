import type {
  BoardChangeIntent,
  BoardRejectionReason,
  GmToken,
} from "@role-manager/protocol";
import type { BoardToken } from "./boardState";
import { toDrawingIntent } from "./drawingOutbox";
import type { DrawingOp, DrawingUndoEntry } from "./drawingUndo";
import type { TokenOp, UndoEntry } from "./tokenUndo";

/*
 * Changes to tokens that the screen shows before the server has agreed (F4-8). Pure.
 *
 * The scene the server confirmed is never edited here. What is on screen is that scene with
 * the changes waiting for an answer laid on top (`applyChanges`); when the server rejects one
 * it is dropped from the list and the screen goes back to what the server has. That is the
 * whole "undo the optimistic change": there is nothing to undo, only something to stop drawing.
 *
 * One change travels at a time. Each carries the scene revision the client holds, and the
 * next one can only use the revision the server returns in `board.accepted`.
 */

export interface Change {
  requestId: string;
  sceneId: string;
  /** A token's change, or (F4-9) a drawing's: both share this list and its one-at-a-time rule. */
  op: TokenOp | DrawingOp;
  /** What to push on the undo stack when accepted. `null` for an add: made from the real id. */
  undo: UndoEntry | DrawingUndoEntry | null;
  /** An undo the game master asked for: it does not make an entry of its own. */
  isUndo: boolean;
  /** When it was sent. Absent while it waits its turn. */
  sentAt?: number;
  /** An undone removal: the id the token had before, so older undo entries can follow it. */
  replaces?: string;
  /** An add: the id the server gave, learned from `token.created` just before `board.accepted`. */
  confirmedId?: string;
}

export type Outbox = readonly Change[];
export const EMPTY_OUTBOX: Outbox = [];

/** The id a token has on screen until the server gives it one. */
export const PENDING_PREFIX = "pending-";
export const isPendingId = (id: string) => id.startsWith(PENDING_PREFIX);
export const pendingId = (requestId: string) => `${PENDING_PREFIX}${requestId}`;

/**
 * Adds a change at the end. A move of a token whose earlier move has not been sent yet
 * replaces it, so a long drag or a run of key presses does not build a queue; the entry for
 * undo keeps where the token started.
 */
export function enqueue(outbox: Outbox, change: Change): Outbox {
  const { op } = change;
  if (op.kind === "move" && !change.isUndo) {
    const index = outbox.findIndex(
      (queued) =>
        queued.sentAt === undefined &&
        !queued.isUndo &&
        queued.op.kind === "move" &&
        queued.op.tokenId === op.tokenId,
    );
    if (index >= 0) {
      const queued = outbox[index]!;
      const merged: Change = {
        ...change,
        requestId: queued.requestId,
        undo: queued.undo,
      };
      return outbox.map((c, i) => (i === index ? merged : c));
    }
  }
  return [...outbox, change];
}

export const inFlight = (outbox: Outbox): Change | undefined =>
  outbox[0]?.sentAt !== undefined ? outbox[0] : undefined;

/** The change to send now: the first, if none is waiting for an answer. */
export function nextToSend(outbox: Outbox): Change | undefined {
  const head = outbox[0];
  return head && head.sentAt === undefined ? head : undefined;
}

export function markSent(
  outbox: Outbox,
  requestId: string,
  at: number,
): Outbox {
  return outbox.map((c) =>
    c.requestId === requestId ? { ...c, sentAt: at } : c,
  );
}

/** The server accepted it: out of the list, returned to be recorded. */
export function settle(
  outbox: Outbox,
  requestId: string,
): { outbox: Outbox; change: Change | undefined } {
  const change = outbox.find((c) => c.requestId === requestId);
  if (!change) return { outbox, change: undefined };
  return { outbox: outbox.filter((c) => c !== change), change };
}

/**
 * The server refused it. That change stops being drawn. After a conflict, everything else
 * that waits was drawn on a scene the client no longer trusts, so it all goes.
 */
export function reject(
  outbox: Outbox,
  requestId: string,
  reason: BoardRejectionReason,
): { outbox: Outbox; dropped: Change[] } {
  const change = outbox.find((c) => c.requestId === requestId);
  if (!change) return { outbox, dropped: [] };
  if (reason === "conflict")
    return { outbox: EMPTY_OUTBOX, dropped: [...outbox] };
  return { outbox: outbox.filter((c) => c !== change), dropped: [change] };
}

/** Whether the change in flight has waited longer than `ms` (a dropped message gets no answer). */
export function expired(outbox: Outbox, now: number, ms: number): boolean {
  const head = inFlight(outbox);
  return head?.sentAt !== undefined && now - head.sentAt >= ms;
}

/**
 * `token.created` arrived while an add is in flight: if it is that token (same name, place
 * and size), remember its id and stop drawing the stand-in, so the token is not drawn twice.
 */
export function confirmAdd(
  outbox: Outbox,
  token: GmToken | BoardToken,
): Outbox {
  const head = inFlight(outbox);
  if (!head || head.op.kind !== "add" || head.confirmedId !== undefined)
    return outbox;
  const { token: wanted } = head.op;
  const match =
    token.name === wanted.name &&
    token.x === wanted.x &&
    token.y === wanted.y &&
    token.width === wanted.width &&
    token.height === wanted.height;
  return match
    ? outbox.map((c) => (c === head ? { ...c, confirmedId: token.id } : c))
    : outbox;
}

/**
 * The tokens as they should be drawn: the confirmed ones with the waiting changes on top.
 * A token no change touches keeps its identity, so the canvas redraws only what moved.
 */
export function applyChanges(
  tokens: BoardToken[],
  outbox: Outbox,
  sceneId: string,
): BoardToken[] {
  let result = tokens;
  for (const { op, sceneId: changeScene, confirmedId } of outbox) {
    if (changeScene !== sceneId) continue;
    switch (op.kind) {
      case "add":
        // Once the real token has arrived, the stand-in would be a twin.
        if (confirmedId === undefined) {
          result = [...result, { ...op.token, id: op.tempId }];
        }
        break;
      case "move":
        result = result.map((t) =>
          t.id === op.tokenId ? { ...t, x: op.x, y: op.y } : t,
        );
        break;
      case "update":
        result = result.map((t) => {
          if (t.id !== op.tokenId) return t;
          const next: BoardToken = { ...t };
          for (const [key, value] of Object.entries(op.changes)) {
            if (value !== undefined)
              (next as unknown as Record<string, unknown>)[key] = value;
          }
          return next;
        });
        break;
      case "remove":
        result = result.filter((t) => t.id !== op.tokenId);
        break;
    }
  }
  return result;
}

/** The message that sends a change, with the revision the client holds. */
export function toIntent(
  change: Change,
  roomId: string,
  revision: number,
): BoardChangeIntent {
  const base = {
    roomId,
    sceneId: change.sceneId,
    requestId: change.requestId,
    expectedRevision: revision,
  };
  const { op } = change;
  switch (op.kind) {
    case "drawing.add":
    case "drawing.update":
    case "drawing.remove":
      return toDrawingIntent(change, roomId, revision);
    case "add":
      return { type: "token.add", ...base, ...op.token };
    case "move":
      return {
        type: "token.move",
        ...base,
        tokenId: op.tokenId,
        x: op.x,
        y: op.y,
      };
    case "update":
      return {
        type: "token.update",
        ...base,
        tokenId: op.tokenId,
        ...op.changes,
      };
    case "remove":
      return { type: "token.remove", ...base, tokenId: op.tokenId };
  }
}
