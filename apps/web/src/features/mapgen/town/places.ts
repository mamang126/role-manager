/** Places of interest suggested to the game master: a tavern, a smithy… on real houses. */
import { createRng, pick } from "../random";
import type { Town } from "./generate";
import { centroid, distance } from "./polygon";

export const PLACE_KINDS = [
  "tavern",
  "inn",
  "smithy",
  "shop",
  "healer",
  "stables",
] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];

export interface Place {
  x: number;
  y: number;
  name: string;
}

export function suggestPlaces(
  town: Town,
  seed: number,
  /** The name of a place of that kind, built from the translations. */
  nameOf: (kind: PlaceKind, chance: () => number) => string,
): Place[] {
  const rng = createRng(seed);
  // Places are in the town, not on a farm lost in the fields.
  const middle =
    town.fountain ?? centroid(town.buildings.map((b) => b.shape[0]!));
  const houses = town.buildings
    .map((b) => centroid(b.shape))
    .sort((a, b) => distance(a, middle) - distance(b, middle));
  const near = houses.slice(0, Math.ceil(houses.length * 0.6));
  const result: Place[] = [];
  for (const kind of PLACE_KINDS) {
    for (let tries = 0; tries < 40 && near.length; tries++) {
      const [x, y] = pick(rng, near);
      if (result.some((p) => distance([p.x, p.y], [x, y]) < 70)) continue;
      result.push({ x, y, name: nameOf(kind, rng) });
      break;
    }
  }
  return result;
}
