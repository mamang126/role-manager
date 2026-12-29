import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { validateEntries } from "./index";

function load(name: string): unknown[] {
  const url = new URL(`../content/es/${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as unknown[];
}

const FILES = [
  "conditions",
  "backgrounds",
  "species",
  "feats",
  "classes",
  "equipment",
  "spells",
  "terms",
];
const all = (): unknown[] => FILES.flatMap(load);

describe("imported content", () => {
  test("the 15 conditions of the SRD are present and valid", () => {
    const conditions = load("conditions");
    const result = validateEntries(conditions);
    expect(result.ok ? [] : result.errors).toEqual([]);
    expect(conditions).toHaveLength(15);
  });

  test("4 backgrounds, 9 species and 17 feats, as the PDF index and chapters list them", () => {
    expect(load("backgrounds")).toHaveLength(4);
    expect(load("species")).toHaveLength(9);
    expect(load("feats")).toHaveLength(17);
  });

  test("the 12 classes of the SRD have their level 1 table and features", () => {
    const classes = load("classes") as {
      id: string;
      savingThrows: string[];
      features: { level: number }[];
    }[];
    expect(classes).toHaveLength(12);
    for (const c of classes) {
      expect(c.savingThrows).toHaveLength(2);
      expect(c.features.length).toBeGreaterThan(0);
      expect(c.features.every((f) => f.level === 1)).toBe(true);
    }
  });

  test("equipment: 38 weapons, 13 armors, 25 tools and 81 adventuring items, with numbers as data", () => {
    const equipment = load("equipment") as {
      id: string;
      kind: string;
      weightKg?: number;
      cost?: { amount: number; coin: string };
      strength?: number;
      mastery?: string;
    }[];
    const count = (kind: string) =>
      equipment.filter((e) => e.kind === kind).length;
    expect(count("weapon")).toBe(38);
    expect(count("armor")).toBe(13);
    expect(count("tool")).toBe(25);
    expect(count("gear")).toBe(81);
    const get = (id: string) => equipment.find((e) => e.id === id);
    expect(get("dagger")).toMatchObject({
      weightKg: 0.5,
      cost: { amount: 2, coin: "gp" },
      mastery: "nick",
    });
    expect(get("dart")).toMatchObject({
      weightKg: 0.125,
      cost: { amount: 5, coin: "cp" },
    });
    expect(get("plate-armor")).toMatchObject({
      weightKg: 32.5,
      cost: { amount: 1500, coin: "gp" },
      strength: 15,
    });
    expect(get("potion-of-healing")?.weightKg).toBe(0.25);
  });

  test("spells: 27 cantrips and 57 level 1 spells, with their classes and casting data", () => {
    const spells = load("spells") as {
      id: string;
      level: number;
      classes: string[];
      concentration: boolean;
      ritual: boolean;
      components: { verbal: boolean; somatic: boolean };
    }[];
    expect(spells.filter((s) => s.level === 0)).toHaveLength(27);
    expect(spells.filter((s) => s.level === 1)).toHaveLength(57);
    const get = (id: string) => spells.find((s) => s.id === id);
    expect(get("magic-missile")).toMatchObject({
      level: 1,
      classes: ["sorcerer", "wizard"],
      concentration: false,
    });
    expect(get("detect-magic")?.ritual).toBe(true);
    expect(get("detect-magic")?.concentration).toBe(true);
    expect(get("sleep")?.classes).toEqual(["bard", "sorcerer", "wizard"]);
    expect(
      spells.every((s) => s.classes.length > 0 && s.components !== undefined),
    ).toBe(true);
  });

  test("the glossary: 141 terms besides the 15 conditions, with their tables as rows", () => {
    const terms = load("terms") as {
      id: string;
      page: number;
      refs: string[];
      text: { es: string };
    }[];
    // 158 headings on pages 194 to 210: 15 conditions, 141 terms, the section title and the
    // last row of the abbreviations table, which the page break cuts off.
    expect(terms).toHaveLength(141);
    expect(terms.every((t) => t.page >= 194 && t.page <= 210)).toBe(true);
    const get = (id: string) => terms.find((t) => t.id === id);
    expect(get("tipos-de-dano")?.text.es).toContain("Relámpago | Electricidad");
    expect(get("convenciones-del-glosario")?.text.es).toContain(
      "VD | Valor de desafío",
    );
    expect(get("romper-objetos")?.text.es).toContain(
      "Grande (carreta, mesa de comedor) | 5 (1d10) | 27 (5d10)",
    );
    // «Consulta también “Agarrado” y “Ataque sin armas”» becomes links.
    expect(get("agarrar")?.refs).toEqual(
      expect.arrayContaining(["condition/grappled", "term/ataque-sin-armas"]),
    );
    expect(get("hostil")?.refs).toContain("term/influir");
  });

  test("every reference resolves across all content files", () => {
    const result = validateEntries(all());
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  test("the tables of the species keep their rows", () => {
    const species = load("species") as {
      id: string;
      traits: { id: string; text: { es: string } }[];
    }[];
    const text = (sp: string, trait: string): string =>
      species.find((s) => s.id === sp)?.traits.find((t) => t.id === trait)?.text
        .es ?? "";
    expect(text("dragonborn", "draconic-ancestry")).toContain("Oropel | Fuego");
    expect(text("elf", "elven-lineage")).toContain(
      "Drow | El alcance de tu visión en la oscuridad aumenta a 36 m. También conoces el truco luces danzantes. | Fuego feérico | Oscuridad",
    );
    expect(text("tiefling", "fiendish-legacy")).toContain(
      "Infernal | Tienes resistencia al daño de fuego. También conoces el truco descarga de fuego. | Reprensión infernal | Oscuridad",
    );
    // The cells of the table do not stay behind in the next trait.
    expect(text("tiefling", "darkvision")).not.toContain("Nivel 3");
  });

  test("no layout leftovers: soft hyphens, split words or stray spaces", () => {
    for (const entry of all()) {
      const text = JSON.stringify(entry);
      expect(text).not.toContain(String.fromCodePoint(0x00ad));
      expect(text).not.toContain(String.fromCodePoint(0x2011));
      expect(text).not.toMatch(/Documento de referencia del sistema/);
      expect(text).not.toMatch(/\b\w ontra\b/);
      expect(text).not.toContain(String.fromCodePoint(0x200b));
      expect(text).not.toMatch(/\w- \p{Ll}/u);
      expect(text).not.toMatch(/ \\n|\\n /);
    }
  });
});
