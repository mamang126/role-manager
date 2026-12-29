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
  "rules",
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

  test("the glossary is complete: in the PDF's order, and its family lists match its entries", () => {
    const terms = load("terms") as {
      id: string;
      name: { es: string };
      text: { es: string };
    }[];
    const rules = load("rules") as { id: string; text: { es: string } }[];
    const fold = (s: string) =>
      s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    // The glossary is alphabetical. A false heading («R Ritual S Componente») or a lost entry
    // would break the order; the only exceptions are the PDF's own: the introduction, and
    // «Ataques de oportunidad» before «Ataque sin armas».
    const names = terms.map((t) => fold(t.name.es));
    const descents = names.flatMap((n, i) =>
      i > 0 && (names[i - 1] ?? "") > n ? [`${names[i - 1]} > ${n}`] : [],
    );
    expect(descents).toEqual([
      "convenciones del glosario > accion",
      "ataques de oportunidad > ataque sin armas",
    ]);
    // Each family entry lists its members, and every member is an entry of the glossary.
    const known = new Set([
      ...names,
      ...(load("conditions") as { name: { es: string } }[]).map((c) =>
        fold(c.name.es),
      ),
    ]);
    // The list is the paragraph of names between commas, without a full stop.
    const list = (text: string) =>
      (
        text.split("\n\n").find((p) => !p.includes(".") && p.includes(", ")) ??
        ""
      )
        .split(", ")
        .filter(Boolean);
    const families: [string, number][] = [
      ["accion", 12],
      ["area-de-efecto", 6],
    ];
    for (const [id, count] of families) {
      const members = list(terms.find((t) => t.id === id)?.text.es ?? "");
      expect(members).toHaveLength(count);
      expect(members.every((m) => known.has(fold(m)))).toBe(true);
    }
    const hazards = list(rules.find((r) => r.id === "peligros")?.text.es ?? "");
    expect(hazards).toHaveLength(5);
    expect(hazards.every((m) => known.has(fold(m)))).toBe(true);
  });

  test("rules: 45 sections of the three rules chapters, with their tables as rows", () => {
    const rules = load("rules") as {
      id: string;
      category: string;
      page: number;
      text: { es: string };
    }[];
    const count = (c: string) => rules.filter((r) => r.category === c).length;
    // The index of «Cómo jugar» lists 37 sections.
    expect(count("como-jugar")).toBe(37);
    expect(count("creacion-de-personajes")).toBe(5 + 1);
    expect(count("conjuros")).toBe(2);
    const text = (id: string): string =>
      rules.find((r) => r.id === id)?.text.es ?? "";
    expect(text("acciones")).toContain(
      "Esconderse | Haces una prueba de Destreza (Sigilo).",
    );
    expect(text("progresion-de-niveles")).toContain("20 | 355 000 | +6");
    expect(text("multiclase")).toContain(
      "20 | 4 | 3 | 3 | 3 | 3 | 2 | 2 | 1 | 1",
    );
    // A table as wide as the page keeps its third column in its own section.
    expect(text("comenzar-en-niveles-superiores")).toContain(
      "17–20 | 20 000 po más 1d10 × 250 po más equipo inicial normal | 2 comunes, 4 infrecuentes, 3 raros y 1 muy raro",
    );
    expect(text("multiclase")).not.toContain("infrecuente");
    expect(text("bagatelas")).toContain(
      "00 | Una urna de metal que contiene las cenizas de un héroe",
    );
    // A table cut by a column or a page keeps one header: 100 trinkets and one header row.
    expect(text("bagatelas").match(/^\d\d \| /gm)).toHaveLength(100);
    expect(text("bagatelas").match(/^1d100 \| Bagatela$/gm)).toHaveLength(1);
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

describe("vocabulary", () => {
  const vocabulary = JSON.parse(
    readFileSync(
      new URL("../content/es/vocabulary.json", import.meta.url),
      "utf8",
    ),
  ) as Record<string, Record<string, string>>;

  test("names every ID the entries store that the interface shows", () => {
    const entries = all() as Record<string, unknown>[];
    const used = {
      abilities: new Set<string>(),
      skills: new Set<string>(),
      schools: new Set<string>(),
      damageTypes: new Set<string>(),
      mastery: new Set<string>(),
    };
    for (const e of entries) {
      for (const a of [
        ...((e.savingThrows as string[]) ?? []),
        ...((e.primaryAbilities as string[]) ?? []),
        ...((e.abilityScores as string[]) ?? []),
      ]) {
        used.abilities.add(a);
      }
      const skills = [
        ...((e.skills as string[]) ?? []),
        ...((e.skillChoices as { from: string[] })?.from ?? []),
      ];
      for (const s of skills) used.skills.add(s);
      if (e.type === "spell") used.schools.add(e.school as string);
      if (e.kind === "weapon") {
        used.damageTypes.add((e.damage as { type: string }).type);
        used.mastery.add(e.mastery as string);
      }
    }
    for (const [group, ids] of Object.entries(used)) {
      expect([...ids].filter((id) => !vocabulary[group]?.[id])).toEqual([]);
    }
  });
});

describe("guide «Tu primera partida»", () => {
  test("its links resolve, every section that states rules has one and it reads in under ten minutes", async () => {
    const { GUIDE_LINK, loadCatalog, loadGuide } = await import("./content");
    const guide = loadGuide(loadCatalog());
    const paragraphs = guide.sections.flatMap((s) => s.paragraphs);
    const words = paragraphs
      .join(" ")
      .replace(/\]\([^)]*\)/g, "")
      .split(/\s+/).length;
    // 200 words a minute is a slow reader: 10 minutes are 2000 words.
    expect(words).toBeLessThan(2000);
    for (const section of guide.sections) {
      const links = section.paragraphs.flatMap((p) => [
        ...p.matchAll(GUIDE_LINK),
      ]);
      // The last section is practical advice, with no rule to point at.
      if (section.id !== "que-llevar") expect(links.length).toBeGreaterThan(0);
    }
  });

  test("a broken link is refused", async () => {
    const { loadCatalog, GUIDE_LINK } = await import("./content");
    expect("[x](rule/no-existe)".match(GUIDE_LINK)).toHaveLength(1);
    expect(loadCatalog().get("rule", "no-existe")).toBeUndefined();
  });
});
