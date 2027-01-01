import type { MapPlace } from "@role-manager/protocol";
import { describe, expect, test } from "bun:test";
import type { SceneListItem } from "./boardState";
import {
  ancestors,
  childrenOf,
  contextTab,
  groupPlaces,
  ownTool,
  sceneKind,
  screenState,
} from "./layout";

const scenes: SceneListItem[] = [
  { id: "a", name: "Reino" },
  { id: "b", name: "Ciudad", parentId: "a", placeId: 1 },
  { id: "c", name: "Bodega", parentId: "b", placeId: 2 },
  { id: "d", name: "Aparte" },
];

const place = (id: number, kind: MapPlace["kind"]) =>
  ({ id, kind, name: `P${id}`, x: 0, y: 0, seed: 1 }) as unknown as MapPlace;

describe("screenState", () => {
  test("claims nothing until the server has said", () => {
    expect(screenState(undefined, "a")).toBe("unknown");
  });
  test("says whether the table sees this scene, another one or none", () => {
    expect(screenState("a", "a")).toBe("here");
    expect(screenState("a", "b")).toBe("other");
    expect(screenState(null, "a")).toBe("nothing");
    expect(screenState("a", null)).toBe("other");
  });
});

describe("ownTool and contextTab", () => {
  test("a dungeon has fog, a kingdom has places, the rest has neither", () => {
    expect(ownTool({ isDungeon: true, hasPlaces: false })).toBe("fog");
    expect(ownTool({ isDungeon: false, hasPlaces: true })).toBe("places");
    expect(ownTool({ isDungeon: false, hasPlaces: false })).toBeNull();
  });
  test("the second tab follows the scene", () => {
    expect(contextTab({ isDungeon: true, hasPlaces: false })).toBe("dungeon");
    expect(contextTab({ isDungeon: false, hasPlaces: true })).toBe("places");
    expect(contextTab({ isDungeon: false, hasPlaces: false })).toBe("map");
  });
});

describe("ancestors and childrenOf", () => {
  test("lists the scenes it hangs from, the outermost first", () => {
    expect(ancestors(scenes, "c").map((s) => s.id)).toEqual(["a", "b"]);
    expect(ancestors(scenes, "a")).toEqual([]);
    expect(ancestors(scenes, null)).toEqual([]);
  });
  test("survives a parent that is missing or a loop", () => {
    expect(ancestors([{ id: "x", name: "X", parentId: "gone" }], "x")).toEqual(
      [],
    );
    const loop: SceneListItem[] = [
      { id: "x", name: "X", parentId: "y" },
      { id: "y", name: "Y", parentId: "x" },
    ];
    expect(ancestors(loop, "x").length).toBeLessThanOrEqual(2);
  });
  test("children are the scenes hanging straight from one", () => {
    expect(childrenOf(scenes, "a").map((s) => s.id)).toEqual(["b"]);
    expect(childrenOf(scenes, "d")).toEqual([]);
  });
});

describe("groupPlaces", () => {
  test("puts each kind in its group and drops the empty ones", () => {
    const groups = groupPlaces([
      place(1, "ruins"),
      place(2, "capital"),
      place(3, "city"),
      place(4, "cave"),
    ]);
    expect(groups.map((g) => g.group)).toEqual(["cities", "explore"]);
    expect(groups[0]!.places.map((p) => p.id)).toEqual([2, 3]);
    expect(groups[1]!.places.map((p) => p.id)).toEqual([1, 4]);
  });
  test("villages are their own group", () => {
    expect(groupPlaces([place(1, "village")])[0]!.group).toBe("villages");
    expect(groupPlaces([])).toEqual([]);
  });
});

describe("sceneKind", () => {
  test("only the scene that is loaded is known to be a dungeon or a kingdom", () => {
    const held = { sceneId: "a", isDungeon: false, hasPlaces: true };
    expect(sceneKind(scenes[0]!, held)).toBe("realm");
    expect(sceneKind(scenes[1]!, held)).toBe("place");
    expect(sceneKind(scenes[3]!, held)).toBe("map");
    expect(
      sceneKind(scenes[0]!, {
        sceneId: "a",
        isDungeon: true,
        hasPlaces: false,
      }),
    ).toBe("dungeon");
  });
});
