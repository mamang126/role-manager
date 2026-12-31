import { describe, expect, test } from "bun:test";
import {
  DEFAULT_OPTIONS,
  generateRealm,
  type RealmOptions,
  type RealmWords,
} from "./generate";

const word = (name: string) => name;
const words: RealmWords = {
  realm: word,
  sea: word,
  lake: word,
  forest: word,
  mountains: word,
  port: word,
  riverside: word,
  villa: word,
  ruins: word,
  tower: word,
  cave: word,
};
const make = (changes: Partial<RealmOptions> = {}) =>
  generateRealm({ ...DEFAULT_OPTIONS, seed: 4127, ...changes }, words);
const of = (realm: ReturnType<typeof make>, ...kinds: string[]) =>
  realm.sites.filter((s) => kinds.includes(s.kind));

describe("generateRealm", () => {
  test("the same options give the same map", () => {
    expect(make()).toEqual(make());
    expect(make({ seed: 5 }).coast).not.toEqual(make().coast);
  });

  test("places as many towns and landmarks as asked", () => {
    const realm = make({ cities: 2, villages: 4, landmarks: 5 });
    expect(of(realm, "capital")).toHaveLength(1);
    expect(of(realm, "city")).toHaveLength(2);
    expect(of(realm, "village")).toHaveLength(4);
    expect(of(realm, "ruins", "tower", "cave")).toHaveLength(5);
    expect(new Set(realm.sites.map((s) => s.name)).size).toBe(
      realm.sites.length,
    );
  });

  test("changing the number of villages keeps the land and the cities", () => {
    const [few, many] = [make({ villages: 2 }), make({ villages: 9 })];
    expect(many.coast).toEqual(few.coast);
    expect(of(many, "capital", "city")).toEqual(of(few, "capital", "city"));
    expect(of(many, "village").slice(0, 2)).toEqual(of(few, "village"));
  });

  test("none of something means none", () => {
    const realm = make({
      forests: 0,
      mountains: 0,
      rivers: 0,
      roads: false,
      landmarks: 0,
    });
    expect(realm.forests).toEqual([]);
    expect(realm.highlands).toEqual([]);
    expect(realm.rivers).toEqual([]);
    expect(realm.roads).toEqual([]);
    expect(of(realm, "ruins", "tower", "cave")).toEqual([]);
    expect(
      realm.glyphs.filter((g) => ["mountain", "pine", "tree"].includes(g.kind)),
    ).toEqual([]);
  });

  test("every kind of terrain can be generated at its fullest", () => {
    for (const terrain of ["island", "coast", "inland"] as const) {
      const realm = make({
        terrain,
        cities: 6,
        villages: 12,
        forests: 3,
        mountains: 3,
        rivers: 3,
      });
      expect(realm.coast.length + realm.rivers.length).toBeGreaterThan(0);
      expect(of(realm, "village").length).toBeGreaterThan(6);
    }
  });
});
