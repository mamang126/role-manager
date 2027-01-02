import { describe, expect, test } from "bun:test";
import type { GmDungeon } from "@role-manager/protocol";
import { groupPrepared, groupSummary, type CreatureToken } from "./prepared";

const token = (id: string, x: number, name = "Goblin"): CreatureToken => ({
  id,
  x,
  y: 50,
  width: 50,
  height: 50,
  name,
  hidden: false,
  monsterId: name.startsWith("Lobo") ? "lobo" : "goblin",
});

const dungeon: GmDungeon = {
  data: {
    name: "Cripta",
    width: 12,
    height: 5,
    areas: [
      {
        id: 7,
        kind: "room",
        number: 2,
        title: "Osario",
        rects: [[5, 1, 3, 3]],
      },
      { id: 3, kind: "room", number: 1, rects: [[1, 1, 3, 3]] },
    ],
    doors: [],
    stairs: [],
    traps: [],
    props: [],
  },
  state: { revealed: [3], open: [], found: [], traps: [] },
};

describe("enemies left ready", () => {
  test("in a dungeon they go by room, in order, with what the party has seen", () => {
    const groups = groupPrepared(
      [
        token("b", 300, "Goblin (B)"),
        token("c", 100, "Lobo"),
        token("a", 250, "Goblin (A)"),
        token("far", 550),
      ],
      dungeon,
    );
    expect(
      groups.map((g) => [g.kind, g.number, g.title, g.discovered]),
    ).toEqual([
      ["room", 1, undefined, true],
      ["room", 2, "Osario", false],
      ["outside", undefined, undefined, false],
    ]);
    expect(groups[1]!.tokens.map((t) => t.id)).toEqual(["a", "b"]);
    expect(groupSummary(groups[1]!.tokens)).toBe("Goblin ×2");
  });

  test("on a map without rooms they go by creature", () => {
    const groups = groupPrepared([
      token("a", 0, "Goblin 2"),
      token("b", 0, "Lobo"),
      token("c", 0, "Goblin (A)"),
    ]);
    expect(groups.map((g) => groupSummary(g.tokens))).toEqual([
      "Goblin ×2",
      "Lobo",
    ]);
    expect(groups.every((g) => g.discovered)).toBe(true);
  });
});
