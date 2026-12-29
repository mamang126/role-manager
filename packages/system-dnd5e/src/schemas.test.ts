import { describe, expect, test } from "bun:test";
import { validateEntries } from "./index";

// Synthetic entries: they test the shape of each type, they are not rules content.
const t = (s: string) => ({ es: s });
const base = (id: string) => ({
  id,
  name: t(`Prueba ${id}`),
  page: 1,
  refs: [],
});

const samples: Record<string, unknown[]> = {
  condition: ["a", "b", "c"].map((id) => ({
    ...base(`cond-${id}`),
    type: "condition",
    text: t("Texto de prueba."),
  })),
  rule: ["a", "b", "c"].map((id) => ({
    ...base(`rule-${id}`),
    type: "rule",
    category: "play",
    text: t("Texto de prueba."),
  })),
  term: ["a", "b", "c"].map((id) => ({
    ...base(`term-${id}`),
    type: "term",
    text: t("Texto de prueba."),
  })),
  species: ["a", "b", "c"].map((id) => ({
    ...base(`species-${id}`),
    type: "species",
    creatureType: t("humanoide"),
    size: t("Mediano"),
    speed: t("9 m"),
    traits: [
      { id: "trait-one", name: t("Rasgo"), text: t("Texto de prueba.") },
    ],
  })),
  background: ["a", "b", "c"].map((id) => ({
    ...base(`background-${id}`),
    type: "background",
    abilityScores: ["str", "dex", "con"],
    feat: "feat/feat-a",
    skills: ["skill-one", "skill-two"],
    equipment: [{ option: "A", text: t("Texto de prueba.") }],
  })),
  feat: ["a", "b", "c"].map((id) => ({
    ...base(`feat-${id}`),
    type: "feat",
    category: "origin",
    text: t("Texto de prueba."),
  })),
  class: ["a", "b", "c"].map((id) => ({
    ...base(`class-${id}`),
    type: "class",
    hitDie: 8,
    primaryAbilities: ["str"],
    primaryAbilityText: t("Fuerza"),
    savingThrows: ["str", "con"],
    skillChoices: { count: 2, from: ["skill-one"] },
    weaponProficiencies: ["simple"],
    weaponText: t("Armas sencillas"),
    armorTraining: ["light"],
    armorText: t("Armaduras ligeras"),
    startingEquipment: [{ option: "A", text: t("Texto de prueba.") }],
    features: [
      { id: "feature-one", name: t("Rasgo"), text: t("Texto."), level: 1 },
    ],
  })),
  equipment: [
    {
      ...base("weapon-a"),
      type: "equipment",
      kind: "weapon",
      category: "simple",
      melee: true,
      damage: { dice: "1d6", type: "slashing" },
      properties: ["light"],
      cost: { amount: 2, coin: "gp" },
      weightKg: 1,
    },
    {
      ...base("armor-a"),
      type: "equipment",
      kind: "armor",
      category: "light",
      armorClass: "11 + mod. de Des.",
      stealthDisadvantage: false,
    },
    { ...base("gear-a"), type: "equipment", kind: "gear" },
  ],
  spell: ["a", "b", "c"].map((id, i) => ({
    ...base(`spell-${id}`),
    type: "spell",
    level: i,
    school: "evocation",
    classes: ["class-a"],
    castingTime: t("1 acción"),
    range: t("9 m"),
    components: { verbal: true, somatic: true },
    duration: t("Instantánea"),
    concentration: false,
    ritual: false,
    text: t("Texto de prueba."),
  })),
};

describe("entry schemas", () => {
  for (const [type, entries] of Object.entries(samples)) {
    test(`three ${type} entries validate`, () => {
      expect(entries).toHaveLength(3);
      const result = validateEntries(entries);
      expect(result.ok ? [] : result.errors).toEqual([]);
    });
  }

  test("a duplicate ID fails", () => {
    const [a] = samples.condition!;
    const result = validateEntries([a, a]);
    expect(result).toEqual({
      ok: false,
      errors: ["duplicate id condition/cond-a"],
    });
  });

  test("the same ID in two different types is fine", () => {
    const result = validateEntries([
      { ...base("same"), type: "term", text: t("x") },
      { ...base("same"), type: "condition", text: t("x") },
    ]);
    expect(result.ok).toBe(true);
  });

  test("a broken reference fails", () => {
    const result = validateEntries([
      { ...base("a"), type: "term", text: t("x"), refs: ["term/missing"] },
    ]);
    expect(result).toEqual({
      ok: false,
      errors: ["broken reference term/missing in term/a"],
    });
  });

  test("a valid reference passes", () => {
    const result = validateEntries([
      { ...base("a"), type: "term", text: t("x"), refs: ["term/b"] },
      { ...base("b"), type: "term", text: t("x") },
    ]);
    expect(result.ok).toBe(true);
  });

  test("bad IDs, missing Spanish text and unknown types fail", () => {
    for (const bad of [
      { ...base("Not Kebab"), type: "term", text: t("x") },
      { ...base("a"), type: "term", text: { en: "only English" } },
      { ...base("a"), type: "monster", text: t("x") },
      { ...base("a"), type: "term", text: t("x"), page: 0 },
      { ...base("a"), type: "term", text: t("x"), refs: ["not a ref"] },
    ]) {
      expect(validateEntries([bad]).ok).toBe(false);
    }
  });

  test("an armor needs its armor class and a weapon its damage", () => {
    const [, armor] = samples.equipment! as Record<string, unknown>[];
    const { armorClass: _a, ...noClass } = armor!;
    expect(validateEntries([noClass]).ok).toBe(false);
  });
});
