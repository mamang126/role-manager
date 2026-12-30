import { describe, expect, test } from "bun:test";
import type { BoardToken } from "./boardState";
import {
  EMPTY_OUTBOX,
  applyChanges,
  confirmAdd,
  enqueue,
  expired,
  inFlight,
  markSent,
  nextToSend,
  pendingId,
  reject,
  settle,
  toIntent,
  type Change,
  type Outbox,
} from "./tokenOutbox";

const scene = "s1";
const token = (id: string, extra: Partial<BoardToken> = {}): BoardToken => ({
  id,
  x: 0,
  y: 0,
  width: 70,
  height: 70,
  name: id,
  color: "#2563eb",
  assetId: null,
  hidden: false,
  characterId: null,
  ...extra,
});
const base: BoardToken[] = [token("a"), token("b", { x: 140 })];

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

describe("what is drawn: the server's scene with the waiting changes on top", () => {
  test("nothing waiting means the very same tokens", () => {
    expect(applyChanges(base, EMPTY_OUTBOX, scene)).toBe(base);
  });

  test("a move, an update and a removal show at once", () => {
    const outbox = [
      change({ kind: "move", tokenId: "a", x: 70, y: 70 }),
      change({
        kind: "update",
        tokenId: "b",
        changes: { hidden: true, name: "B2" },
      }),
    ];
    const drawn = applyChanges(base, outbox, scene);
    expect(drawn[0]).toMatchObject({ id: "a", x: 70, y: 70 });
    expect(drawn[1]).toMatchObject({
      id: "b",
      hidden: true,
      name: "B2",
      x: 140,
    });
    const removed = applyChanges(
      base,
      [change({ kind: "remove", tokenId: "a" })],
      scene,
    );
    expect(removed.map((t) => t.id)).toEqual(["b"]);
  });

  test("an add shows a stand-in under a temporary id", () => {
    const add = change({
      kind: "add",
      tempId: pendingId("r-add"),
      token: { ...token("x"), id: undefined } as never,
    });
    const drawn = applyChanges(base, [add], scene);
    expect(drawn).toHaveLength(3);
    expect(drawn[2]!.id).toBe("pending-r-add");
  });

  test("tokens no change touches keep their identity", () => {
    const drawn = applyChanges(
      base,
      [change({ kind: "move", tokenId: "a", x: 9, y: 9 })],
      scene,
    );
    expect(drawn[1]).toBe(base[1]!);
  });

  test("changes of another scene are not drawn", () => {
    const other = change({ kind: "remove", tokenId: "a" }, { sceneId: "s2" });
    expect(applyChanges(base, [other], scene)).toBe(base);
  });
});

describe("a rejection takes the drawn change back by its request id", () => {
  test("a refused move: the token is where the server has it", () => {
    const move = change({ kind: "move", tokenId: "a", x: 700, y: 700 });
    const other = change({ kind: "move", tokenId: "b", x: 1, y: 1 });
    let outbox: Outbox = enqueue(enqueue(EMPTY_OUTBOX, move), other);
    outbox = markSent(outbox, move.requestId, 0);
    const result = reject(outbox, move.requestId, "limit");
    expect(result.dropped.map((c) => c.requestId)).toEqual([move.requestId]);
    const drawn = applyChanges(base, result.outbox, scene);
    expect(drawn[0]).toBe(base[0]!);
    // What else was waiting is still drawn: it did not fail.
    expect(drawn[1]).toMatchObject({ x: 1, y: 1 });
  });

  test("a refused add: the stand-in disappears", () => {
    const add = change({
      kind: "add",
      tempId: pendingId("r"),
      token: { ...token("x"), id: undefined } as never,
    });
    const result = reject(enqueue(EMPTY_OUTBOX, add), add.requestId, "limit");
    expect(applyChanges(base, result.outbox, scene)).toBe(base);
  });

  test("a refused removal: the token is back", () => {
    const remove = change({ kind: "remove", tokenId: "a" });
    const result = reject(
      enqueue(EMPTY_OUTBOX, remove),
      remove.requestId,
      "not_found",
    );
    expect(applyChanges(base, result.outbox, scene).map((t) => t.id)).toEqual([
      "a",
      "b",
    ]);
  });

  test("a conflict drops everything waiting, since it was drawn on a stale scene", () => {
    const first = change({ kind: "move", tokenId: "a", x: 1, y: 1 });
    const second = change({
      kind: "update",
      tokenId: "b",
      changes: { name: "z" },
    });
    const result = reject(
      enqueue(enqueue(EMPTY_OUTBOX, first), second),
      first.requestId,
      "conflict",
    );
    expect(result.outbox).toEqual([]);
    expect(result.dropped).toEqual([first, second]);
  });

  test("an answer to a request that is not ours changes nothing", () => {
    const first = change({ kind: "move", tokenId: "a", x: 1, y: 1 });
    const outbox = enqueue(EMPTY_OUTBOX, first);
    expect(reject(outbox, "someone-else", "conflict")).toEqual({
      outbox,
      dropped: [],
    });
    expect(settle(outbox, "someone-else")).toEqual({
      outbox,
      change: undefined,
    });
  });

  test("every reason the server gives is handled the same way", () => {
    for (const reason of [
      "not_found",
      "limit",
      "invalid_asset",
      "invalid_character",
    ] as const) {
      const c = change({
        kind: "update",
        tokenId: "a",
        changes: { assetId: "zz" },
      });
      const result = reject(enqueue(EMPTY_OUTBOX, c), c.requestId, reason);
      expect(applyChanges(base, result.outbox, scene)).toBe(base);
    }
  });
});

describe("one change travels at a time", () => {
  test("the first goes out, the rest wait until it is answered", () => {
    const a = change({ kind: "move", tokenId: "a", x: 1, y: 1 });
    const b = change({ kind: "remove", tokenId: "b" });
    let outbox = enqueue(enqueue(EMPTY_OUTBOX, a), b);
    expect(nextToSend(outbox)).toBe(a);
    outbox = markSent(outbox, a.requestId, 10);
    expect(nextToSend(outbox)).toBeUndefined();
    expect(inFlight(outbox)?.requestId).toBe(a.requestId);
    const settled = settle(outbox, a.requestId);
    expect(settled.change?.requestId).toBe(a.requestId);
    expect(nextToSend(settled.outbox)?.requestId).toBe(b.requestId);
  });

  test("moves of the same token that wait are merged: one message, the last position", () => {
    const blocker = change({ kind: "remove", tokenId: "b" });
    const first = change(
      { kind: "move", tokenId: "a", x: 1, y: 1 },
      { undo: { kind: "move", tokenId: "a", from: { x: 0, y: 0 } } },
    );
    const second = change(
      { kind: "move", tokenId: "a", x: 5, y: 5 },
      { undo: { kind: "move", tokenId: "a", from: { x: 1, y: 1 } } },
    );
    let outbox = enqueue(EMPTY_OUTBOX, blocker);
    outbox = markSent(outbox, blocker.requestId, 0);
    outbox = enqueue(enqueue(outbox, first), second);
    expect(outbox).toHaveLength(2);
    const merged = outbox[1]!;
    expect(merged.op).toEqual({ kind: "move", tokenId: "a", x: 5, y: 5 });
    expect(merged.requestId).toBe(first.requestId);
    // Undoing it goes back to where the token began, not to the middle.
    expect(merged.undo).toEqual({
      kind: "move",
      tokenId: "a",
      from: { x: 0, y: 0 },
    });
  });

  test("a move already sent is not merged: it keeps its answer", () => {
    const first = change({ kind: "move", tokenId: "a", x: 1, y: 1 });
    const sent = markSent(enqueue(EMPTY_OUTBOX, first), first.requestId, 0);
    const next = enqueue(
      sent,
      change({ kind: "move", tokenId: "a", x: 2, y: 2 }),
    );
    expect(next).toHaveLength(2);
  });

  test("a change that gets no answer in time is noticed", () => {
    const a = change({ kind: "move", tokenId: "a", x: 1, y: 1 });
    const outbox = markSent(enqueue(EMPTY_OUTBOX, a), a.requestId, 1000);
    expect(expired(outbox, 3999, 3000)).toBe(false);
    expect(expired(outbox, 4000, 3000)).toBe(true);
    expect(expired(EMPTY_OUTBOX, 99999, 3000)).toBe(false);
  });
});

describe("an add and the token the server creates", () => {
  const wanted = {
    ...token("x"),
    id: undefined,
    name: "Goblin",
    x: 70,
    y: 70,
  } as never;
  const add = () => change({ kind: "add", tempId: "pending-1", token: wanted });

  test("when the real token arrives, the stand-in stops being drawn and its id is kept", () => {
    const sent = markSent(enqueue(EMPTY_OUTBOX, add()), "r" + n, 0);
    const real = token("server-id", { name: "Goblin", x: 70, y: 70 });
    const confirmed = confirmAdd(sent, real);
    expect(confirmed[0]!.confirmedId).toBe("server-id");
    // The confirmed scene now holds the real token: the screen shows one, not two.
    const withReal = [...base, real];
    expect(applyChanges(withReal, confirmed, scene)).toBe(withReal);
  });

  test("another token that arrives meanwhile is not taken for it", () => {
    const sent = markSent(enqueue(EMPTY_OUTBOX, add()), "r" + n, 0);
    const stranger = token("someone-elses", { name: "Orco", x: 70, y: 70 });
    expect(confirmAdd(sent, stranger)).toBe(sent);
  });

  test("nothing in flight, nothing to confirm", () => {
    const waiting = enqueue(EMPTY_OUTBOX, add());
    expect(
      confirmAdd(waiting, token("z", { name: "Goblin", x: 70, y: 70 })),
    ).toBe(waiting);
  });
});

describe("the message that is sent", () => {
  test("each kind carries the revision the client holds", () => {
    const rev = 7;
    expect(
      toIntent(
        change({ kind: "move", tokenId: "a", x: 1, y: 2 }, { requestId: "m" }),
        "room",
        rev,
      ),
    ).toEqual({
      type: "token.move",
      roomId: "room",
      sceneId: scene,
      requestId: "m",
      expectedRevision: 7,
      tokenId: "a",
      x: 1,
      y: 2,
    });
    expect(
      toIntent(
        change(
          { kind: "update", tokenId: "a", changes: { hidden: true } },
          { requestId: "u" },
        ),
        "room",
        rev,
      ),
    ).toMatchObject({
      type: "token.update",
      tokenId: "a",
      hidden: true,
      expectedRevision: 7,
    });
    expect(
      toIntent(
        change({ kind: "remove", tokenId: "a" }, { requestId: "d" }),
        "room",
        rev,
      ),
    ).toMatchObject({ type: "token.remove", tokenId: "a" });
    const added = toIntent(
      change(
        {
          kind: "add",
          tempId: "pending-x",
          token: {
            x: 1,
            y: 2,
            width: 70,
            height: 70,
            name: "G",
            color: "#fff",
            hidden: false,
            characterId: null,
            assetId: null,
          },
        },
        { requestId: "n" },
      ),
      "room",
      rev,
    );
    expect(added).toMatchObject({
      type: "token.add",
      name: "G",
      expectedRevision: 7,
    });
    expect("tempId" in added).toBe(false);
  });
});
