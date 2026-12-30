import { describe, expect, test } from "bun:test";
import type { GmToken } from "@role-manager/protocol";
import {
  UNDO_LIMIT,
  inverseOp,
  popUndo,
  pushUndo,
  remapToken,
  undoEntryFor,
  type UndoEntry,
  type UndoStack,
} from "./tokenUndo";

const token = (id: string, extra: Partial<GmToken> = {}): GmToken => ({
  id,
  x: 70,
  y: 140,
  width: 70,
  height: 70,
  name: id,
  color: "#2563eb",
  assetId: null,
  hidden: false,
  characterId: null,
  ...extra,
});

describe("the undo stack", () => {
  test("the last action is the first undone", () => {
    let stack: UndoStack = [];
    stack = pushUndo(stack, { kind: "add", tokenId: "a" });
    stack = pushUndo(stack, {
      kind: "move",
      tokenId: "a",
      from: { x: 0, y: 0 },
    });
    stack = pushUndo(stack, { kind: "add", tokenId: "b" });
    const order: string[] = [];
    for (let popped = popUndo(stack); popped; popped = popUndo(popped.stack)) {
      order.push(`${popped.entry.kind}`);
      stack = popped.stack;
    }
    expect(order).toEqual(["add", "move", "add"]);
    expect(stack).toEqual([]);
  });

  test("an empty stack has nothing to undo", () => {
    expect(popUndo([])).toBeUndefined();
  });

  test("it keeps the last fifty actions", () => {
    let stack: UndoStack = [];
    for (let i = 0; i < UNDO_LIMIT + 10; i += 1) {
      stack = pushUndo(stack, { kind: "add", tokenId: `t${i}` });
    }
    expect(stack).toHaveLength(UNDO_LIMIT);
    expect(stack[0]).toEqual({ kind: "add", tokenId: "t10" });
    expect(stack.at(-1)).toEqual({
      kind: "add",
      tokenId: `t${UNDO_LIMIT + 9}`,
    });
  });

  test("pushing and popping leave the earlier stack untouched", () => {
    const base = pushUndo([], { kind: "add", tokenId: "a" });
    pushUndo(base, { kind: "add", tokenId: "b" });
    popUndo(base);
    expect(base).toHaveLength(1);
  });
});

describe("the entry of each action", () => {
  test("a move remembers where the token was", () => {
    expect(
      undoEntryFor({ kind: "move", tokenId: "a", x: 0, y: 0 }, token("a")),
    ).toEqual({ kind: "move", tokenId: "a", from: { x: 70, y: 140 } });
  });

  test("an update remembers only the fields it changes", () => {
    expect(
      undoEntryFor(
        {
          kind: "update",
          tokenId: "a",
          changes: { name: "Orco", hidden: true },
        },
        token("a", { name: "Goblin" }),
      ),
    ).toEqual({
      kind: "update",
      tokenId: "a",
      before: { name: "Goblin", hidden: false },
    });
  });

  test("a removal remembers the whole token, hidden state and portrait included", () => {
    const gone = token("a", {
      hidden: true,
      characterId: "c1",
      assetId: "img",
    });
    expect(undoEntryFor({ kind: "remove", tokenId: "a" }, gone)).toEqual({
      kind: "remove",
      token: { ...gone },
    });
  });

  test("an add has no entry yet: it needs the id the server gives", () => {
    expect(
      undoEntryFor(
        {
          kind: "add",
          tempId: "p",
          token: { ...token("x"), id: undefined } as never,
        },
        undefined,
      ),
    ).toBeNull();
  });

  test("a token that is not there gives no entry", () => {
    expect(
      undoEntryFor({ kind: "move", tokenId: "zz", x: 1, y: 1 }, undefined),
    ).toBeNull();
  });
});

describe("the opposite intent", () => {
  test("undoing an add removes the token", () => {
    expect(inverseOp({ kind: "add", tokenId: "a" }, "p")).toEqual({
      kind: "remove",
      tokenId: "a",
    });
  });

  test("undoing a move moves it back", () => {
    expect(
      inverseOp({ kind: "move", tokenId: "a", from: { x: 7, y: 8 } }, "p"),
    ).toEqual({ kind: "move", tokenId: "a", x: 7, y: 8 });
  });

  test("undoing an update restores the old fields", () => {
    expect(
      inverseOp(
        { kind: "update", tokenId: "a", before: { hidden: false } },
        "p",
      ),
    ).toEqual({ kind: "update", tokenId: "a", changes: { hidden: false } });
  });

  test("undoing a removal adds the token again, with everything it had but its id", () => {
    const gone = token("a", {
      hidden: true,
      characterId: "c1",
      assetId: "img",
    });
    const op = inverseOp({ kind: "remove", token: gone }, "pending-1");
    expect(op).toEqual({
      kind: "add",
      tempId: "pending-1",
      token: {
        x: 70,
        y: 140,
        width: 70,
        height: 70,
        name: "a",
        color: "#2563eb",
        assetId: "img",
        hidden: true,
        characterId: "c1",
      },
    });
  });
});

describe("a token that comes back under a new id", () => {
  test("older entries follow it", () => {
    const gone = token("old");
    const stack: UndoStack = [
      { kind: "add", tokenId: "old" },
      { kind: "move", tokenId: "old", from: { x: 0, y: 0 } },
      { kind: "update", tokenId: "other", before: { name: "x" } },
      { kind: "remove", token: gone },
    ];
    const next = remapToken(stack, "old", "new");
    expect(next).toEqual([
      { kind: "add", tokenId: "new" },
      { kind: "move", tokenId: "new", from: { x: 0, y: 0 } },
      { kind: "update", tokenId: "other", before: { name: "x" } },
      { kind: "remove", token: { ...gone, id: "new" } },
    ] satisfies UndoEntry[]);
    // The stack it started from was not changed.
    expect(stack[0]).toEqual({ kind: "add", tokenId: "old" });
  });
});
