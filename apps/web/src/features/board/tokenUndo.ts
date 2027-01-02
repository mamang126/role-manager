import type { GmToken } from "@role-manager/protocol";
import type { BoardToken } from "./boardState";
import type { Point } from "./view";

/*
 * Undoing the game master's last actions on tokens (F4-8). Pure. The stack holds what is
 * needed to send the opposite intent; it is made when the server accepts a change, never
 * before, so it only ever holds what really happened.
 */

/** The fields of a token that an update may change. */
export interface TokenChanges {
  width?: number;
  height?: number;
  name?: string;
  color?: string;
  hidden?: boolean;
  characterId?: string | null;
  assetId?: string | null;
}

export const CHANGE_KEYS = [
  "width",
  "height",
  "name",
  "color",
  "hidden",
  "characterId",
  "assetId",
] as const satisfies readonly (keyof TokenChanges)[];

/** A token as it is created: everything but its id, which the server gives. */
export type NewToken = Omit<GmToken, "id">;

export type TokenOp =
  | { kind: "add"; tempId: string; token: NewToken }
  | { kind: "move"; tokenId: string; x: number; y: number }
  | { kind: "update"; tokenId: string; changes: TokenChanges }
  | { kind: "remove"; tokenId: string };

export type UndoEntry =
  /** Undo: remove it. */
  | { kind: "add"; tokenId: string }
  /** Undo: put it back where it was. */
  | { kind: "move"; tokenId: string; from: Point }
  /** Undo: restore the fields that were changed. */
  | { kind: "update"; tokenId: string; before: TokenChanges }
  /** Undo: add it again (it gets a new id). */
  | { kind: "remove"; token: GmToken };

/** Most actions that can be undone. */
export const UNDO_LIMIT = 50;

export type UndoStack = readonly UndoEntry[];

export function pushUndo(stack: UndoStack, entry: UndoEntry): UndoStack {
  const next = [...stack, entry];
  return next.length > UNDO_LIMIT ? next.slice(next.length - UNDO_LIMIT) : next;
}

/** Takes the last entry out. `undefined` if there is nothing to undo. */
export function popUndo(
  stack: UndoStack,
): { entry: UndoEntry; stack: UndoStack } | undefined {
  const entry = stack.at(-1);
  return entry ? { entry, stack: stack.slice(0, -1) } : undefined;
}

/** The token as the game master's view holds it, with the fields only that view has filled in. */
export function asGmToken(token: BoardToken): GmToken {
  return {
    id: token.id,
    x: token.x,
    y: token.y,
    width: token.width,
    height: token.height,
    name: token.name,
    color: token.color,
    assetId: token.assetId,
    hidden: token.hidden ?? false,
    characterId: token.characterId ?? null,
    ...(token.monsterId ? { monsterId: token.monsterId } : {}),
  };
}

/**
 * What undoing `op` will take, from the token as it was before. `null` for an add: its
 * entry needs the id the server gives, so it is made when the change is accepted.
 */
export function undoEntryFor(
  op: TokenOp,
  before: BoardToken | undefined,
): UndoEntry | null {
  if (op.kind === "add" || !before) return null;
  switch (op.kind) {
    case "move":
      return {
        kind: "move",
        tokenId: op.tokenId,
        from: { x: before.x, y: before.y },
      };
    case "update": {
      const gm = asGmToken(before);
      const saved: Record<string, unknown> = {};
      for (const key of CHANGE_KEYS) {
        if (op.changes[key] !== undefined) saved[key] = gm[key];
      }
      return {
        kind: "update",
        tokenId: op.tokenId,
        before: saved as TokenChanges,
      };
    }
    case "remove":
      return { kind: "remove", token: asGmToken(before) };
  }
}

/**
 * The operation that undoes an entry. `tempId` names the token an undone removal brings back
 * while the server has not given it its real id.
 */
export function inverseOp(entry: UndoEntry, tempId: string): TokenOp {
  switch (entry.kind) {
    case "add":
      return { kind: "remove", tokenId: entry.tokenId };
    case "move":
      return {
        kind: "move",
        tokenId: entry.tokenId,
        x: entry.from.x,
        y: entry.from.y,
      };
    case "update":
      return { kind: "update", tokenId: entry.tokenId, changes: entry.before };
    case "remove": {
      const { id: _id, ...token } = entry.token;
      return { kind: "add", tempId, token };
    }
  }
}

/**
 * A removed token that comes back has a new id. Entries further down the stack that name the
 * old one now name the new one; otherwise undoing them would hit a token that no longer exists.
 */
export function remapToken(
  stack: UndoStack,
  from: string,
  to: string,
): UndoStack {
  return stack.map((entry) => {
    if (entry.kind === "remove") {
      return entry.token.id === from
        ? { kind: "remove", token: { ...entry.token, id: to } }
        : entry;
    }
    return entry.tokenId === from ? { ...entry, tokenId: to } : entry;
  });
}
