import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { validateEntries } from "./index";

function load(name: string): unknown[] {
  const url = new URL(`../content/es/${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as unknown[];
}

const FILES = ["conditions", "backgrounds", "species", "feats", "classes"];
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
