import { describe, expect, test } from "bun:test";
import { loadCatalog } from "./content";

const catalog = loadCatalog();
const { creation } = catalog;

describe("creation data", () => {
  test("has the level 1 row of the twelve classes", () => {
    expect(Object.keys(creation.classes)).toHaveLength(12);
    expect(creation.classes.wizard).toMatchObject({
      cantrips: 3,
      preparedSpells: 4,
      spellSlots: 2,
      spellbook: 6,
      spellAbility: "int",
    });
    expect(creation.classes.warlock).toMatchObject({
      spellSlots: 1,
      invocations: 1,
    });
    expect(creation.classes.barbarian).toMatchObject({
      rages: 2,
      rageDamage: 2,
      weaponMastery: 2,
    });
    expect(creation.classes.fighter).toMatchObject({
      secondWind: 2,
      weaponMastery: 3,
    });
  });

  test("every ID it names exists", () => {
    const has = (type: string, id: string) =>
      expect(catalog.get(type, id), `${type}/${id}`).toBeDefined();
    for (const data of Object.values(creation.classes)) {
      for (const id of data.recommendedCantrips) has("spell", id);
      for (const id of data.recommendedSpells) has("spell", id);
    }
    const options = [
      ...Object.values(creation.classes),
      ...Object.values(creation.backgrounds),
    ].flatMap((x) => x.equipment);
    for (const option of options) {
      for (const item of option.items) {
        if ("id" in item) has("equipment", item.id);
      }
    }
    for (const s of Object.values(creation.species)) {
      for (const l of s.lineages) {
        for (const id of [...l.cantrips, ...l.spells]) has("spell", id);
      }
    }
    for (const id of creation.tools.artisan) has("equipment", id);
    has("feat", creation.recommendations.fightingStyle);
    has("feat", creation.recommendations.humanFeat);
  });

  test("carries the tables of «Creación de personajes»", () => {
    expect(creation.standardScores).toEqual([15, 14, 13, 12, 10, 8]);
    expect(creation.pointBuy.points).toBe(27);
    expect(creation.proficiencyBonus).toBe(2);
    expect(Object.keys(creation.skills)).toHaveLength(18);
    expect(creation.alignments).toHaveLength(9);
    expect(creation.languages.standard).toHaveLength(10);
    // The modifier table is the usual formula; the engine relies on it.
    for (const row of creation.modifiers) {
      for (let s = row.from; s <= row.to; s++) {
        expect(Math.floor((s - 10) / 2)).toBe(row.modifier);
      }
    }
  });
});
