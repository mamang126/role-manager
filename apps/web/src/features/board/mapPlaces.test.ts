import { describe, expect, test } from "bun:test";
import { MapPlacesSchema } from "@role-manager/protocol";
import {
  DEFAULT_OPTIONS,
  generateRealm,
  type RealmWords,
} from "../mapgen/generate";
import { realmPlaces } from "../mapgen/realmPlaces";
import { hitPlace, placeRequest, sceneOfPlace } from "./mapPlaces";

const words = new Proxy({} as RealmWords, {
  get: (_, kind) => (name: string) => `${String(kind)} ${name}`,
});

describe("places of a kingdom", () => {
  const realm = generateRealm({ ...DEFAULT_OPTIONS, seed: 7 }, words);
  const places = realmPlaces(realm);

  test("every site is a valid place, over the exported image", () => {
    expect(places.length).toBe(realm.sites.length);
    expect(MapPlacesSchema.safeParse(places).success).toBe(true);
    expect(places[0]!.kind).toBe("capital");
    expect(places[0]!.x).toBe(Math.round(realm.sites[0]!.x * 1.5));
  });

  test("each kind asks for its generator", () => {
    const place = places[0]!;
    const ask = (kind: typeof place.kind) =>
      placeRequest("reino", { ...place, kind });
    expect(ask("capital").town).toMatchObject({
      size: "city",
      walls: true,
      castle: true,
    });
    expect(ask("village").town).toMatchObject({
      size: "village",
      walls: false,
    });
    expect(ask("ruins").dungeon?.theme).toBe("crypt");
    expect(ask("tower").dungeon?.theme).toBe("fortress");
    expect(ask("cave").dungeon?.theme).toBe("lair");
    expect(ask("city")).toMatchObject({
      name: place.name,
      parent: { sceneId: "reino", placeId: place.id },
    });
  });

  test("a tap finds the nearest place, with a wider reach when zoomed out", () => {
    const place = places[0]!;
    const near = { x: place.x + 50, y: place.y };
    expect(hitPlace([place], { x: place.x, y: place.y }, 1)?.id).toBe(place.id);
    expect(hitPlace([place], near, 1)).toBeUndefined();
    expect(hitPlace([place], near, 0.3)?.id).toBe(place.id);
  });

  test("a place leads to the scene made for it", () => {
    const scenes = [
      { id: "reino", name: "Reino" },
      { id: "villa", name: "Villa", parentId: "reino", placeId: 2 },
    ];
    expect(sceneOfPlace(scenes, "reino", 2)?.id).toBe("villa");
    expect(sceneOfPlace(scenes, "reino", 1)).toBeUndefined();
  });
});
