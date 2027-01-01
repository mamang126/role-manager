import type { MapPlace, SceneCreateIntent } from "@role-manager/protocol";
import type { DungeonOptions, DungeonTheme } from "../mapgen/dungeon/generate";
import type { TownOptions } from "../mapgen/town/generate";
import type { SceneListItem } from "./boardState";
import type { Point } from "./view";

export type GeneratorId = "realm" | "town" | "dungeon";

/** Which generator to open, and what it starts with. */
export interface MapRequest {
  /** `pick`: ask which one first. */
  generator: GeneratorId | "pick";
  /** The name it starts with; may be empty. */
  name: string;
  /** Hangs the new scene from another one. */
  parent?: NonNullable<SceneCreateIntent["parent"]>;
  town?: Partial<TownOptions>;
  dungeon?: Partial<DungeonOptions>;
  onCreated?: () => void;
}

const DUNGEONS: Partial<Record<MapPlace["kind"], DungeonTheme>> = {
  ruins: "crypt",
  tower: "fortress",
  cave: "lair",
};

/** The map a place of a kingdom asks for (D-85). */
export function placeRequest(sceneId: string, place: MapPlace): MapRequest {
  const base = {
    name: place.name,
    parent: { sceneId, placeId: place.id },
  };
  const theme = DUNGEONS[place.kind];
  if (theme) {
    return {
      ...base,
      generator: "dungeon",
      dungeon: { theme, seed: place.seed },
    };
  }
  const village = place.kind === "village";
  return {
    ...base,
    generator: "town",
    town: {
      seed: place.seed,
      size: village ? "village" : "city",
      walls: !village,
      castle: place.kind === "capital",
      river: place.river,
      coast: place.coast,
    },
  };
}

/** The scene made for a place, if any. */
export const sceneOfPlace = (
  scenes: readonly SceneListItem[],
  sceneId: string,
  placeId: number,
) => scenes.find((s) => s.parentId === sceneId && s.placeId === placeId);

/** Radius of a marker, in map units. */
export const PLACE_RADIUS = 36;
/** A finger needs at least this many screen pixels around the middle of one. */
const HIT_SCREEN_PIXELS = 22;

/** The place under a tap at `point`, with the view at `scale`; the nearest one wins. */
export function hitPlace(
  places: readonly MapPlace[],
  point: Point,
  scale: number,
): MapPlace | undefined {
  const reach = Math.max(PLACE_RADIUS, HIT_SCREEN_PIXELS / scale);
  let best: MapPlace | undefined;
  let nearest = reach;
  for (const place of places) {
    const away = Math.hypot(place.x - point.x, place.y - point.y);
    if (away <= nearest) {
      best = place;
      nearest = away;
    }
  }
  return best;
}
