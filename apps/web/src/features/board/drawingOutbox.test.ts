import { describe, expect, test } from "bun:test";
import type { BoardDrawing } from "./boardState";
import {
  applyDrawingChanges,
  confirmDrawingAdd,
  toDrawingIntent,
} from "./drawingOutbox";
import type { DrawingOp } from "./drawingUndo";
import {
  EMPTY_OUTBOX,
  applyChanges,
  enqueue,
  markSent,
  nextToSend,
  pendingId,
  reject,
  settle,
  toIntent,
  type Change,
} from "./tokenOutbox";

const scene = "s1";
const drawing = (
  id: string,
  extra: Partial<BoardDrawing> = {},
): BoardDrawing => ({
  id,
  data: { kind: "line", from: [0, 0], to: [100, 0] },
  color: "#dc2626",
  thickness: 10,
  hidden: false,
  ...extra,
});
const base: BoardDrawing[] = [drawing("a"), drawing("b")];

let n = 0;
function change(op: Change["op"], extra: Partial<Change> = {}): Change {
  n += 1;
  return {
    requestId: `r${n}`,
    sceneId: scene,
    op,
    undo: null,
    isUndo: false,
    ...extra,
  };
}

const newDrawing = {
  data: { kind: "rectangle", x: 5, y: 5, width: 20, height: 10 },
  color: "#2563eb",
  thickness: 20,
  hidden: false,
} as const;

describe("what is drawn: the server's drawings with the waiting changes on top", () => {
  test("nothing waiting is the very same list", () => {
    expect(applyDrawingChanges(base, EMPTY_OUTBOX, scene)).toBe(base);
  });

  test("an add shows at once under a pending id; the rest keep their identity", () => {
    const outbox = [
      change({
        kind: "drawing.add",
        tempId: pendingId("q"),
        drawing: newDrawing,
      }),
    ];
    const drawn = applyDrawingChanges(base, outbox, scene);
    expect(drawn).toHaveLength(3);
    expect(drawn[2]).toMatchObject({ id: "pending-q", color: "#2563eb" });
    expect(drawn[0]).toBe(base[0]!);
    expect(drawn[1]).toBe(base[1]!);
  });

  test("an update changes only that drawing; a removal takes it out", () => {
    const outbox = [
      change({
        kind: "drawing.update",
        drawingId: "a",
        changes: { color: "#16a34a", hidden: true },
      }),
      change({ kind: "drawing.remove", drawingId: "b" }),
    ];
    const drawn = applyDrawingChanges(base, outbox, scene);
    expect(drawn).toEqual([drawing("a", { color: "#16a34a", hidden: true })]);
  });

  test("changes of another scene are not drawn here", () => {
    const outbox = [
      change(
        { kind: "drawing.remove", drawingId: "a" },
        { sceneId: "elsewhere" },
      ),
    ];
    expect(applyDrawingChanges(base, outbox, scene)).toBe(base);
  });

  test("drawing changes leave the tokens alone, and token changes the drawings", () => {
    const tokens = [
      {
        id: "t",
        x: 0,
        y: 0,
        width: 70,
        height: 70,
        name: "T",
        color: "#000",
        assetId: null,
      },
    ];
    const outbox = [change({ kind: "drawing.remove", drawingId: "a" })];
    expect(applyChanges(tokens, outbox, scene)).toBe(tokens);
    const moved = [change({ kind: "move", tokenId: "t", x: 1, y: 1 })];
    expect(applyDrawingChanges(base, moved, scene)).toBe(base);
  });

  test("once the real drawing has arrived, the stand-in is not drawn twice", () => {
    const outbox = [
      change(
        { kind: "drawing.add", tempId: "pending-q", drawing: newDrawing },
        { confirmedId: "real" },
      ),
    ];
    expect(applyDrawingChanges(base, outbox, scene)).toBe(base);
  });
});

describe("matching drawing.created with the add in flight", () => {
  const add = (extra: Partial<Change> = {}) =>
    change(
      { kind: "drawing.add", tempId: "pending-q", drawing: newDrawing },
      { sentAt: 1, ...extra },
    );

  test("the same shape, colour and width is that drawing", () => {
    const outbox = [add()];
    const confirmed = confirmDrawingAdd(outbox, { ...newDrawing, id: "real" });
    expect(confirmed[0]!.confirmedId).toBe("real");
  });

  test("another drawing is not", () => {
    const outbox = [add()];
    expect(
      confirmDrawingAdd(outbox, {
        ...newDrawing,
        id: "x",
        color: "#000000",
      }),
    ).toBe(outbox);
    expect(
      confirmDrawingAdd(outbox, {
        ...newDrawing,
        id: "x",
        data: { kind: "rectangle", x: 5, y: 5, width: 21, height: 10 },
      }),
    ).toBe(outbox);
  });

  test("nothing in flight, or a change of another kind, confirms nothing", () => {
    const waiting = [add({ sentAt: undefined })];
    expect(confirmDrawingAdd(waiting, { ...newDrawing, id: "real" })).toBe(
      waiting,
    );
    const removal = [
      change({ kind: "drawing.remove", drawingId: "a" }, { sentAt: 1 }),
    ];
    expect(confirmDrawingAdd(removal, { ...newDrawing, id: "real" })).toBe(
      removal,
    );
  });
});

describe("confirmation and rejection through the shared list", () => {
  test("one change travels at a time, tokens and drawings alike", () => {
    let outbox = enqueue(
      EMPTY_OUTBOX,
      change({ kind: "drawing.remove", drawingId: "a" }),
    );
    outbox = enqueue(
      outbox,
      change({ kind: "move", tokenId: "t", x: 1, y: 1 }),
    );
    const first = nextToSend(outbox)!;
    expect(first.op.kind).toBe("drawing.remove");
    outbox = markSent(outbox, first.requestId, 10);
    expect(nextToSend(outbox)).toBeUndefined();
    const { outbox: rest, change: done } = settle(outbox, first.requestId);
    expect(done).toBe(outbox[0]!);
    expect(nextToSend(rest)!.op.kind).toBe("move");
  });

  test("a refused drawing stops being drawn and the others stay, except after a conflict", () => {
    const a = change({ kind: "drawing.remove", drawingId: "a" });
    const b = change({ kind: "drawing.remove", drawingId: "b" });
    const outbox = [a, b];
    const refused = reject(outbox, a.requestId, "limit");
    expect(refused.outbox).toEqual([b]);
    expect(refused.dropped).toEqual([a]);
    expect(applyDrawingChanges(base, refused.outbox, scene)).toEqual([
      base[0]!,
    ]);
    const stale = reject(outbox, a.requestId, "conflict");
    expect(stale.outbox).toEqual([]);
    expect(stale.dropped).toEqual([a, b]);
    expect(applyDrawingChanges(base, stale.outbox, scene)).toBe(base);
  });

  test("a rejected add leaves nothing of its stand-in", () => {
    const add = change({
      kind: "drawing.add",
      tempId: "pending-q",
      drawing: newDrawing,
    });
    const { outbox } = reject([add], add.requestId, "limit");
    expect(applyDrawingChanges(base, outbox, scene)).toBe(base);
  });
});

describe("the intents that go to the server", () => {
  const sent = (op: DrawingOp) => toIntent(change(op), "room", 7);

  test("add carries the shape, colour, width and whether it is hidden", () => {
    expect(
      sent({ kind: "drawing.add", tempId: "pending-q", drawing: newDrawing }),
    ).toMatchObject({
      type: "drawing.add",
      roomId: "room",
      sceneId: scene,
      expectedRevision: 7,
      ...newDrawing,
    });
  });

  test("update carries only what changes; remove carries the id", () => {
    const update = sent({
      kind: "drawing.update",
      drawingId: "a",
      changes: { hidden: true },
    });
    expect(update).toEqual({
      type: "drawing.update",
      roomId: "room",
      sceneId: scene,
      requestId: expect.any(String),
      expectedRevision: 7,
      drawingId: "a",
      hidden: true,
    });
    expect(sent({ kind: "drawing.remove", drawingId: "a" })).toMatchObject({
      type: "drawing.remove",
      drawingId: "a",
      expectedRevision: 7,
    });
  });

  test("a token change is not a drawing intent", () => {
    expect(() =>
      toDrawingIntent(change({ kind: "remove", tokenId: "t" }), "room", 1),
    ).toThrow();
  });
});
