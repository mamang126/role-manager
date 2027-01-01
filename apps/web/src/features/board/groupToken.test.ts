import { describe, expect, test } from "bun:test";
import type { BoardToken } from "./boardState";
import { findGroupToken, groupAction } from "./groupToken";
import { pendingId } from "./tokenOutbox";
import { cellsLabel, stepCells } from "./tokenGeometry";

const token = (id: string, name: string, extra: Partial<BoardToken> = {}) =>
  ({
    id,
    name,
    x: 0,
    y: 0,
    width: 70,
    height: 70,
    color: "#16a34a",
    assetId: null,
    ...extra,
  }) as BoardToken;

describe("the group token", () => {
  test("is the one with no character and the group's name", () => {
    const list = [
      token("a", "Goblin"),
      token("b", "El grupo", { characterId: "c1" }),
      token("c", "El grupo"),
    ];
    expect(findGroupToken(list, "El grupo")?.id).toBe("c");
  });

  test("a renamed one is not found, so a new one is put and the old stays", () => {
    const list = [token("a", "La compañía")];
    expect(groupAction(list, "El grupo")).toEqual({ kind: "add" });
  });

  test("removes exactly that token", () => {
    const list = [token("a", "Goblin"), token("b", "El grupo")];
    expect(groupAction(list, "El grupo")).toEqual({
      kind: "remove",
      tokenId: "b",
    });
  });

  test("waits while its own add has not been confirmed", () => {
    const list = [token(pendingId("r1"), "El grupo")];
    expect(groupAction(list, "El grupo")).toEqual({ kind: "wait" });
  });

  test("never touches a token of a character", () => {
    const list = [token("a", "El grupo", { characterId: "c" })];
    expect(groupAction(list, "El grupo")).toEqual({ kind: "add" });
  });
});

describe("size steps of the card", () => {
  test("half a cell, then whole cells, inside the limits", () => {
    expect(stepCells(0.5, 1)).toBe(1);
    expect(stepCells(1, 1)).toBe(2);
    expect(stepCells(1.5, 1)).toBe(2);
    expect(stepCells(10, 1)).toBe(10);
    expect(stepCells(2, -1)).toBe(1);
    expect(stepCells(2.5, -1)).toBe(2);
    expect(stepCells(1, -1)).toBe(0.5);
    expect(stepCells(0.5, -1)).toBe(0.5);
  });

  test("says its size in cells", () => {
    expect(cellsLabel(1)).toBe("1×1");
    expect(cellsLabel(0.5)).toBe("0,5×0,5");
  });
});
