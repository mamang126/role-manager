import type { SceneListItem } from "./boardState";

/** A scene of the list with the ones that hang from it (D-85). */
export interface SceneNode {
  scene: SceneListItem;
  children: SceneNode[];
}

/**
 * The flat list as a tree. Brothers keep the order of the list; a scene whose parent is not
 * in it stands on its own.
 */
export function sceneTree(scenes: readonly SceneListItem[]): SceneNode[] {
  const nodes = new Map<string, SceneNode>(
    scenes.map((scene) => [scene.id, { scene, children: [] }]),
  );
  const roots: SceneNode[] = [];
  for (const node of nodes.values()) {
    const parent = nodes.get(node.scene.parentId ?? "");
    (parent?.children ?? roots).push(node);
  }
  return roots;
}

/**
 * The new order of the room after moving a scene one place among its brothers, taking what
 * hangs from it along. `null` if there is nowhere to go.
 */
export function moveScene(
  scenes: readonly SceneListItem[],
  id: string,
  step: -1 | 1,
): string[] | null {
  const roots = sceneTree(scenes);
  let moved = false;
  const swap = (brothers: SceneNode[]) => {
    const from = brothers.findIndex((n) => n.scene.id === id);
    if (from >= 0) {
      const other = brothers[from + step];
      if (!other) return;
      brothers[from + step] = brothers[from]!;
      brothers[from] = other;
      moved = true;
      return;
    }
    for (const node of brothers) swap(node.children);
  };
  swap(roots);
  const flat = (nodes: SceneNode[]): string[] =>
    nodes.flatMap((n) => [n.scene.id, ...flat(n.children)]);
  return moved ? flat(roots) : null;
}
