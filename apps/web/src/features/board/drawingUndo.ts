import type { GmDrawing } from "@role-manager/protocol";
import type { BoardDrawing } from "./boardState";
import { UNDO_LIMIT } from "./tokenUndo";

/*
 * Undoing the game master's last actions on drawings (F4-9). Pure, and the twin of
 * `tokenUndo`: its own stack, because Ctrl+Z undoes drawings or tokens depending on the tool.
 * An entry is made when the server accepts a change, never before.
 */

/** The fields of a drawing that an update may change. */
export interface DrawingChanges {
  /** Where a GIF goes and how big it is. */
  data?: Extract<GmDrawing["data"], { kind: "gif" }>;
  color?: string;
  thickness?: number;
  hidden?: boolean;
}

export const DRAWING_CHANGE_KEYS = [
  "data",
  "color",
  "thickness",
  "hidden",
] as const satisfies readonly (keyof DrawingChanges)[];

/** A drawing as it is created: everything but its id, which the server gives. */
export type NewDrawing = Omit<GmDrawing, "id">;

/** What the game master asks for. Kinds are prefixed so they never meet a token's. */
export type DrawingOp =
  | { kind: "drawing.add"; tempId: string; drawing: NewDrawing }
  | { kind: "drawing.update"; drawingId: string; changes: DrawingChanges }
  | { kind: "drawing.remove"; drawingId: string };

export const isDrawingOp = (op: { kind: string }): op is DrawingOp =>
  op.kind.startsWith("drawing.");

export type DrawingUndoEntry =
  /** Undo: remove it. */
  | { kind: "add"; drawingId: string }
  /** Undo: restore the fields that were changed. */
  | { kind: "update"; drawingId: string; before: DrawingChanges }
  /** Undo: draw it again (it gets a new id). */
  | { kind: "remove"; drawing: GmDrawing };

export type DrawingUndoStack = readonly DrawingUndoEntry[];

export function pushDrawingUndo(
  stack: DrawingUndoStack,
  entry: DrawingUndoEntry,
): DrawingUndoStack {
  const next = [...stack, entry];
  return next.length > UNDO_LIMIT ? next.slice(next.length - UNDO_LIMIT) : next;
}

/** Takes the last entry out. `undefined` if there is nothing to undo. */
export function popDrawingUndo(
  stack: DrawingUndoStack,
): { entry: DrawingUndoEntry; stack: DrawingUndoStack } | undefined {
  const entry = stack.at(-1);
  return entry ? { entry, stack: stack.slice(0, -1) } : undefined;
}

/** The drawing as the game master's view holds it. */
export function asGmDrawing(drawing: BoardDrawing): GmDrawing {
  return {
    id: drawing.id,
    data: drawing.data,
    color: drawing.color,
    thickness: drawing.thickness,
    hidden: drawing.hidden ?? false,
  };
}

/**
 * What undoing `op` will take, from the drawing as it was before. `null` for an add: its
 * entry needs the id the server gives, so it is made when the change is accepted.
 */
export function drawingUndoEntryFor(
  op: DrawingOp,
  before: BoardDrawing | undefined,
): DrawingUndoEntry | null {
  if (op.kind === "drawing.add" || !before) return null;
  if (op.kind === "drawing.remove")
    return { kind: "remove", drawing: asGmDrawing(before) };
  const gm = asGmDrawing(before);
  const saved: Record<string, unknown> = {};
  for (const key of DRAWING_CHANGE_KEYS) {
    if (op.changes[key] !== undefined) saved[key] = gm[key];
  }
  return {
    kind: "update",
    drawingId: op.drawingId,
    before: saved as DrawingChanges,
  };
}

/**
 * The operation that undoes an entry. `tempId` names the drawing an undone removal brings
 * back while the server has not given it its real id.
 */
export function inverseDrawingOp(
  entry: DrawingUndoEntry,
  tempId: string,
): DrawingOp {
  switch (entry.kind) {
    case "add":
      return { kind: "drawing.remove", drawingId: entry.drawingId };
    case "update":
      return {
        kind: "drawing.update",
        drawingId: entry.drawingId,
        changes: entry.before,
      };
    case "remove": {
      const { id: _id, ...drawing } = entry.drawing;
      return { kind: "drawing.add", tempId, drawing };
    }
  }
}

/**
 * A removed drawing that comes back has a new id. Entries further down the stack that name
 * the old one now name the new one; otherwise they would hit a drawing that no longer exists.
 */
export function remapDrawing(
  stack: DrawingUndoStack,
  from: string,
  to: string,
): DrawingUndoStack {
  return stack.map((entry) => {
    if (entry.kind === "remove") {
      return entry.drawing.id === from
        ? { kind: "remove", drawing: { ...entry.drawing, id: to } }
        : entry;
    }
    return entry.drawingId === from ? { ...entry, drawingId: to } : entry;
  });
}
