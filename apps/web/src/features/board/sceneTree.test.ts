import { describe, expect, test } from "bun:test";
import { moveScene, sceneTree, type SceneNode } from "./sceneTree";

const scene = (id: string, parentId?: string) => ({ id, name: id, parentId });
// As created: a kingdom, a loose scene, then maps of the kingdom and of its town.
const scenes = [
  scene("reino"),
  scene("suelta"),
  scene("villa", "reino"),
  scene("ruinas", "reino"),
  scene("cripta", "villa"),
  scene("perdida", "borrada"),
];
const shape = (nodes: SceneNode[]): unknown[] =>
  nodes.map((n) =>
    n.children.length ? [n.scene.id, shape(n.children)] : n.scene.id,
  );

describe("the tree of scenes", () => {
  test("each map hangs from its parent; orphans stand alone", () => {
    expect(shape(sceneTree(scenes))).toEqual([
      ["reino", [["villa", ["cripta"]], "ruinas"]],
      "suelta",
      "perdida",
    ]);
  });

  test("moving swaps brothers and takes along what hangs from them", () => {
    expect(moveScene(scenes, "ruinas", -1)).toEqual([
      "reino",
      "ruinas",
      "villa",
      "cripta",
      "suelta",
      "perdida",
    ]);
    expect(moveScene(scenes, "reino", 1)).toEqual([
      "suelta",
      "reino",
      "villa",
      "cripta",
      "ruinas",
      "perdida",
    ]);
  });

  test("there is nowhere to go past the first or the last brother", () => {
    expect(moveScene(scenes, "villa", -1)).toBeNull();
    expect(moveScene(scenes, "cripta", 1)).toBeNull();
    expect(moveScene(scenes, "nadie", 1)).toBeNull();
  });
});
