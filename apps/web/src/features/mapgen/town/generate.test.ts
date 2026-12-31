import { describe, expect, test } from "bun:test";
import {
  DEFAULT_OPTIONS,
  generateTown,
  population,
  type TownOptions,
  type TownWords,
} from "./generate";
import { suggestPlaces } from "./places";
import { area, centroid, inPolygon, lineDistance } from "./polygon";
import { warpPoint, warpTown } from "./warp";

const word = (name: string) => name;
const words: TownWords = {
  high: word,
  low: word,
  old: word,
  new: word,
  smiths: word,
  weavers: word,
  tanners: word,
  bakers: word,
  market: word,
  gardens: word,
  named: word,
  centre: word,
  temple: word,
  port: word,
  river: word,
  castle: word,
};
const make = (changes: Partial<TownOptions> = {}) =>
  generateTown({ ...DEFAULT_OPTIONS, seed: 4127, ...changes }, words);
const SEEDS = [1, 2, 3, 42, 977, 4127, 90210, 555555];

describe("generateTown", () => {
  test("the same options give the same town", () => {
    expect(make()).toEqual(make());
    expect(make({ seed: 5 }).buildings).not.toEqual(make().buildings);
  });

  test("a city is bigger than a town and a town than a village", () => {
    for (const seed of SEEDS) {
      const village = make({ seed, size: "village" }).buildings.length;
      const town = make({ seed, size: "town" }).buildings.length;
      const city = make({ seed, size: "city" }).buildings.length;
      expect(village).toBeGreaterThan(30);
      expect(town).toBeGreaterThan(village * 2);
      expect(city).toBeGreaterThan(town);
    }
    expect(population(make())).toBeGreaterThan(500);
  });

  test("each part can be turned off", () => {
    const bare = make({
      walls: false,
      castle: false,
      plaza: false,
      temple: false,
      river: false,
      coast: false,
      fields: false,
    });
    expect(bare.walls).toEqual([]);
    expect(bare.towers).toEqual([]);
    expect(bare.gates).toEqual([]);
    expect(bare.keep).toBeNull();
    expect(bare.plaza).toBeNull();
    expect(bare.temple).toBeNull();
    expect(bare.river).toBeNull();
    expect(bare.sea).toBeNull();
    expect(bare.fields).toEqual([]);

    const full = make({ river: true, coast: true });
    expect(full.walls.length).toBeGreaterThan(5);
    expect(full.keep).not.toBeNull();
    expect(full.plaza).not.toBeNull();
    expect(full.temple).not.toBeNull();
    expect(full.river).not.toBeNull();
    expect(full.sea).not.toBeNull();
    expect(full.piers.length).toBeGreaterThan(0);
    expect(full.bridges.length).toBeGreaterThan(0);
    expect(full.roads.length).toBeGreaterThan(0);
  });

  test("no house stands in the sea or in the river", () => {
    for (const seed of SEEDS) {
      const town = make({ seed, river: true, coast: true });
      for (const house of town.buildings)
        for (const corner of house.shape) {
          expect(inPolygon(corner, town.sea!)).toBe(false);
          expect(lineDistance(corner, town.river!.points)).toBeGreaterThan(
            town.river!.width / 2,
          );
        }
    }
  });

  test("houses are real shapes and do not overlap each other", () => {
    for (const seed of SEEDS) {
      const { buildings } = make({ seed, outskirts: false, fields: false });
      for (const house of buildings) {
        expect(area(house.shape)).toBeGreaterThan(20);
        const middle = centroid(house.shape);
        expect(
          buildings.filter((other) => inPolygon(middle, other.shape)),
        ).toHaveLength(1);
      }
    }
  });

  test("changing the names moves nothing", () => {
    const first = make();
    const second = make({ nameSeed: 1 });
    expect(second.name).not.toBe(first.name);
    expect(second.buildings.map((b) => b.shape)).toEqual(
      first.buildings.map((b) => b.shape),
    );
  });

  test("districts have different names and kinds", () => {
    for (const seed of SEEDS) {
      const { districts } = make({ seed, size: "city" });
      expect(districts.length).toBeGreaterThan(3);
      expect(new Set(districts.map((d) => d.kind)).size).toBe(districts.length);
    }
    expect(make({ size: "village", castle: false }).districts).toEqual([]);
  });

  test("suggests places on different houses", () => {
    const town = make();
    const places = suggestPlaces(town, 1, (kind) => kind);
    expect(places.map((p) => p.name)).toContain("tavern");
    expect(new Set(places.map((p) => `${p.x},${p.y}`)).size).toBe(
      places.length,
    );
  });
});

describe("warpTown", () => {
  const warp = { x: 800, y: 550, dx: 40, dy: 0, radius: 100 };

  test("moves what is near and leaves the rest", () => {
    expect(warpPoint([800, 550], [warp])).toEqual([840, 550]);
    expect(warpPoint([900, 550], [warp])).toEqual([900, 550]);
  });

  test("bends long walls and keeps every house", () => {
    const town = make();
    const warped = warpTown(town, [warp]);
    expect(warped.buildings).toHaveLength(town.buildings.length);
    expect(warped.walls[0]!.length).toBeGreaterThan(town.walls[0]!.length);
    expect(warped.fountain![0]).toBeGreaterThan(town.fountain![0]);
    expect(warpTown(town, [])).toBe(town);
  });
});
