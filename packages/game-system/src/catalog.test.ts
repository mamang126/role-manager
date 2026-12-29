import { describe, expect, test } from "bun:test";
import { checkCatalog } from "./catalog";

const e = (type: string, id: string, refs: string[] = []) => ({
  type,
  id,
  refs,
});

describe("checkCatalog", () => {
  test("accepts unique IDs and valid references", () => {
    expect(checkCatalog([e("a", "x", ["b/y"]), e("b", "y")])).toEqual([]);
  });

  test("reports every problem, not only the first", () => {
    expect(
      checkCatalog([
        e("a", "x", ["b/none"]),
        e("a", "x"),
        e("b", "y", ["a/zzz"]),
      ]),
    ).toEqual([
      { kind: "duplicate-id", type: "a", id: "x" },
      { kind: "broken-ref", from: "a/x", ref: "b/none" },
      { kind: "broken-ref", from: "b/y", ref: "a/zzz" },
    ]);
  });
});
