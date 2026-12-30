import type { BoardChangeIntent, GmDrawing } from "@role-manager/protocol";
import type { BoardDrawing } from "./boardState";
import type { DrawingOp } from "./drawingUndo";
import type { Change, Outbox } from "./tokenOutbox";

/*
 * Drawings in the list of changes waiting for the server (F4-9). Pure. They share the one
 * list with the tokens' changes (`tokenOutbox`): every saved change moves the revision of
 * the scene, so a single change travels at a time whatever it is about.
 */

const drawingOf = (change: Change): DrawingOp | undefined =>
  change.op.kind.startsWith("drawing.") ? (change.op as DrawingOp) : undefined;

/** Whether two drawings are the same one (for matching `drawing.created` with an add). */
function sameDrawing(
  a: Pick<GmDrawing, "data" | "color" | "thickness">,
  b: Pick<GmDrawing, "data" | "color" | "thickness">,
): boolean {
  return (
    a.color === b.color &&
    a.thickness === b.thickness &&
    JSON.stringify(a.data) === JSON.stringify(b.data)
  );
}

/**
 * `drawing.created` arrived while a drawing add is in flight: if it is that drawing, remember
 * its id and stop drawing the stand-in, so it is not drawn twice.
 */
export function confirmDrawingAdd(
  outbox: Outbox,
  drawing: GmDrawing | BoardDrawing,
): Outbox {
  const head = outbox[0];
  if (!head || head.sentAt === undefined || head.confirmedId !== undefined)
    return outbox;
  const op = drawingOf(head);
  if (op?.kind !== "drawing.add" || !sameDrawing(op.drawing, drawing))
    return outbox;
  return outbox.map((c) =>
    c === head ? { ...c, confirmedId: drawing.id } : c,
  );
}

/**
 * The drawings as they should be drawn: the confirmed ones with the waiting changes on top.
 * A drawing no change touches keeps its identity, so the canvas redraws only what changed.
 */
export function applyDrawingChanges(
  drawings: BoardDrawing[],
  outbox: Outbox,
  sceneId: string,
): BoardDrawing[] {
  let result = drawings;
  for (const change of outbox) {
    if (change.sceneId !== sceneId) continue;
    const op = drawingOf(change);
    if (!op) continue;
    switch (op.kind) {
      case "drawing.add":
        // Once the real drawing has arrived, the stand-in would be a twin.
        if (change.confirmedId === undefined) {
          result = [...result, { ...op.drawing, id: op.tempId }];
        }
        break;
      case "drawing.update":
        result = result.map((d) => {
          if (d.id !== op.drawingId) return d;
          const next: BoardDrawing = { ...d };
          for (const [key, value] of Object.entries(op.changes)) {
            if (value !== undefined)
              (next as unknown as Record<string, unknown>)[key] = value;
          }
          return next;
        });
        break;
      case "drawing.remove":
        result = result.filter((d) => d.id !== op.drawingId);
        break;
    }
  }
  return result;
}

/** The message that sends a drawing change, with the revision the client holds. */
export function toDrawingIntent(
  change: Change,
  roomId: string,
  revision: number,
): BoardChangeIntent {
  const op = drawingOf(change);
  if (!op) throw new Error("not a drawing change");
  const base = {
    roomId,
    sceneId: change.sceneId,
    requestId: change.requestId,
    expectedRevision: revision,
  };
  switch (op.kind) {
    case "drawing.add":
      return { type: "drawing.add", ...base, ...op.drawing };
    case "drawing.update":
      return {
        type: "drawing.update",
        ...base,
        drawingId: op.drawingId,
        ...op.changes,
      };
    case "drawing.remove":
      return { type: "drawing.remove", ...base, drawingId: op.drawingId };
  }
}
