import type { MapPlace } from "@role-manager/protocol";
import type { SceneListItem } from "./boardState";

/*
 * Small decisions of the game master's board layout (R-3), kept pure so they can be tested.
 */

/** The tools of the rail. `fog` and `places` are the map's own, and never both. */
export type ToolId = "move" | "tokens" | "draw" | "fog" | "places";

/** What the table is looking at, compared with the scene being prepared. */
export type ScreenState = "here" | "other" | "nothing" | "unknown";

/**
 * `shownId` is `undefined` until the server says what is on the table: nothing is claimed
 * before that.
 */
export function screenState(
  shownId: string | null | undefined,
  selectedId: string | null,
): ScreenState {
  if (shownId === undefined) return "unknown";
  if (shownId === null) return "nothing";
  return shownId === selectedId ? "here" : "other";
}

/** The fourth tool, the one each kind of map has for itself (if any). */
export function ownTool(scene: {
  isDungeon: boolean;
  hasPlaces: boolean;
}): "fog" | "places" | null {
  if (scene.isDungeon) return "fog";
  if (scene.hasPlaces) return "places";
  return null;
}

/** The tabs a scene gives the side panel besides «Mesa». */
export type ContextTab = "dungeon" | "places" | "map";

export function contextTab(scene: {
  isDungeon: boolean;
  hasPlaces: boolean;
}): ContextTab {
  return scene.isDungeon ? "dungeon" : scene.hasPlaces ? "places" : "map";
}

/** The scenes a scene hangs from, from the outermost to its own parent. */
export function ancestors(
  scenes: readonly SceneListItem[],
  id: string | null,
): SceneListItem[] {
  const byId = new Map(scenes.map((s) => [s.id, s]));
  const chain: SceneListItem[] = [];
  const seen = new Set<string>();
  let current = id ? byId.get(id) : undefined;
  while (current?.parentId && !seen.has(current.id)) {
    seen.add(current.id);
    const parent = byId.get(current.parentId);
    if (!parent) break;
    chain.unshift(parent);
    current = parent;
  }
  return chain;
}

/** The scenes that hang straight from one. */
export const childrenOf = (scenes: readonly SceneListItem[], id: string) =>
  scenes.filter((s) => s.parentId === id);

export type PlaceGroup = "cities" | "villages" | "explore";

const GROUP_OF: Record<MapPlace["kind"], PlaceGroup> = {
  capital: "cities",
  city: "cities",
  village: "villages",
  ruins: "explore",
  tower: "explore",
  cave: "explore",
};

export const PLACE_GROUPS: readonly PlaceGroup[] = [
  "cities",
  "villages",
  "explore",
];

/** The places by group, in the order of the map inside each group; empty groups are left out. */
export function groupPlaces(
  places: readonly MapPlace[],
): { group: PlaceGroup; places: MapPlace[] }[] {
  return PLACE_GROUPS.map((group) => ({
    group,
    places: places.filter((p) => GROUP_OF[p.kind] === group),
  })).filter((g) => g.places.length > 0);
}

/** What a scene of the list is, as far as it is known, to choose its icon. */
export type SceneKind = "dungeon" | "realm" | "place" | "map";

export function sceneKind(
  item: SceneListItem,
  held?: { sceneId: string; isDungeon: boolean; hasPlaces: boolean },
): SceneKind {
  if (held && held.sceneId === item.id) {
    if (held.isDungeon) return "dungeon";
    if (held.hasPlaces) return "realm";
  }
  return item.placeId !== undefined ? "place" : "map";
}
