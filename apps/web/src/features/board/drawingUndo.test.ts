import { describe, expect, test } from "bun:test";
import type { BoardDrawing } from "./boardState";
import {
  asGmDrawing,
  drawingUndoEntryFor,
  inverseDrawingOp,
  isDrawingOp,
  popDrawingUndo,
  pushDrawingUndo,
  remapDrawing,
  type DrawingUndoEntry,
  type DrawingUndoStack,
} from "./drawingUndo";
import { UNDO_LIMIT } from "./tokenUndo";

const drawing = (extra: Partial<BoardDrawing> = {}): BoardDrawing => ({
  id: "d1",
  data: { kind: "line", from: [0, 0], to: [10, 10] },
  color: "#dc2626",
  thickness: 10,
  hidden: false,
  ...extra,
});

describe("the stack", () => {
  test("last in, first out, and an empty stack gives nothing", () => {
    let stack: DrawingUndoStack = [];
    expect(popDrawingUndo(stack)).toBeUndefined();
    stack = pushDrawingUndo(stack, { kind: "add", drawingId: "a" });
    stack = pushDrawingUndo(stack, { kind: "add", drawingId: "b" });
    const popped = popDrawingUndo(stack)!;
    expect(popped.entry).toEqual({ kind: "add", drawingId: "b" });
    expect(popped.stack).toEqual([{ kind: "add", drawingId: "a" }]);
  });

  test("it remembers only the last actions", () => {
    let stack: DrawingUndoStack = [];
    for (let i = 0; i < UNDO_LIMIT + 10; i += 1) {
      stack = pushDrawingUndo(stack, { kind: "add", drawingId: `d${i}` });
    }
    expect(stack).toHaveLength(UNDO_LIMIT);
    expect(stack[0]).toEqual({ kind: "add", drawingId: "d10" });
  });
});

describe("what to remember before a change", () => {
  test("a removal keeps the whole drawing, with hidden filled in", () => {
    const entry = drawingUndoEntryFor(
      { kind: "drawing.remove", drawingId: "d1" },
      drawing({ hidden: undefined }),
    );
    expect(entry).toEqual({
      kind: "remove",
      drawing: asGmDrawing(drawing({ hidden: false })),
    });
  });

  test("an update keeps only the fields it changes, as they were", () => {
    expect(
      drawingUndoEntryFor(
        { kind: "drawing.update", drawingId: "d1", changes: { color: "#fff" } },
        drawing(),
      ),
    ).toEqual({
      kind: "update",
      drawingId: "d1",
      before: { color: "#dc2626" },
    });
    expect(
      drawingUndoEntryFor(
        {
          kind: "drawing.update",
          drawingId: "d1",
          changes: { hidden: true, thickness: 20 },
        },
        drawing(),
      ),
    ).toEqual({
      kind: "update",
      drawingId: "d1",
      before: { hidden: false, thickness: 10 },
    });
  });

  test("an add has no entry yet (it needs the id the server gives); a missing drawing neither", () => {
    expect(
      drawingUndoEntryFor(
        { kind: "drawing.add", tempId: "t", drawing: asGmDrawing(drawing()) },
        undefined,
      ),
    ).toBeNull();
    expect(
      drawingUndoEntryFor(
        { kind: "drawing.remove", drawingId: "x" },
        undefined,
      ),
    ).toBeNull();
  });
});

describe("the opposite operation", () => {
  test("undoing an add removes it; undoing an update restores the fields", () => {
    expect(inverseDrawingOp({ kind: "add", drawingId: "d1" }, "")).toEqual({
      kind: "drawing.remove",
      drawingId: "d1",
    });
    expect(
      inverseDrawingOp(
        { kind: "update", drawingId: "d1", before: { hidden: false } },
        "",
      ),
    ).toEqual({
      kind: "drawing.update",
      drawingId: "d1",
      changes: { hidden: false },
    });
  });

  test("undoing a removal draws it again, without its old id", () => {
    const entry: DrawingUndoEntry = {
      kind: "remove",
      drawing: asGmDrawing(drawing({ color: "#2563eb", hidden: true })),
    };
    const op = inverseDrawingOp(entry, "pending-x");
    expect(op).toEqual({
      kind: "drawing.add",
      tempId: "pending-x",
      drawing: {
        data: { kind: "line", from: [0, 0], to: [10, 10] },
        color: "#2563eb",
        thickness: 10,
        hidden: true,
      },
    });
    expect("id" in (op as { drawing: object }).drawing).toBe(false);
  });

  test("kinds never meet a token's", () => {
    expect(isDrawingOp({ kind: "drawing.add" })).toBe(true);
    expect(isDrawingOp({ kind: "add" })).toBe(false);
    expect(isDrawingOp({ kind: "remove" })).toBe(false);
  });
});

describe("a drawing that comes back under a new id", () => {
  test("older entries follow it", () => {
    const stack: DrawingUndoStack = [
      { kind: "update", drawingId: "old", before: { color: "#fff" } },
      { kind: "remove", drawing: asGmDrawing(drawing({ id: "old" })) },
      { kind: "add", drawingId: "other" },
    ];
    const next = remapDrawing(stack, "old", "new");
    expect(next[0]).toEqual({
      kind: "update",
      drawingId: "new",
      before: { color: "#fff" },
    });
    expect((next[1] as { drawing: { id: string } }).drawing.id).toBe("new");
    expect(next[2]).toBe(stack[2]!);
  });
});
