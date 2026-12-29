import type { Ability, Background, Feat, Species } from "../src/schemas";
import {
  blockName,
  chapterLines,
  findLine,
  joinParagraphs,
  splitNamedBlocks,
  type Line,
} from "./chapter";
import { applyCorrections } from "./corrections";

/*
 * Character origins: backgrounds, species and feats (SRD 5.2.1, pages 89 to 96).
 * IDs are the names the English SRD uses for the same entries; the PDF prints none.
 */

export const BACKGROUND_IDS: Record<string, string> = {
  Acólito: "acolyte",
  Criminal: "criminal",
  Erudito: "sage",
  Soldado: "soldier",
};

export const SPECIES_IDS: Record<string, string> = {
  Dracónido: "dragonborn",
  Elfo: "elf",
  Enano: "dwarf",
  Gnomo: "gnome",
  Goliat: "goliath",
  Humano: "human",
  Mediano: "halfling",
  Orco: "orc",
  Tiefling: "tiefling",
};

export const FEAT_IDS: Record<string, string> = {
  Alerta: "alert",
  "Atacante salvaje": "savage-attacker",
  Habilidoso: "skilled",
  "Iniciado en la magia": "magic-initiate",
  Apresador: "grappler",
  "Mejora de característica": "ability-score-improvement",
  "Combate con armas a dos manos": "great-weapon-fighting",
  "Combate con dos armas": "two-weapon-fighting",
  Defensa: "defense",
  "Tiro con arco": "archery",
  "Don de la pericia en combate": "boon-of-combat-prowess",
  "Don de la visión verdadera": "boon-of-truesight",
  "Don del ataque imparable": "boon-of-irresistible-offense",
  "Don del destino": "boon-of-fate",
  "Don del espíritu de la noche": "boon-of-the-night-spirit",
  "Don del recuerdo de conjuros": "boon-of-spell-recall",
  "Don del viaje dimensional": "boon-of-dimensional-travel",
};

const FEAT_CATEGORIES: Record<string, string> = {
  "Dote de origen": "origin",
  "Dote general": "general",
  "Dote de estilo de combate": "fighting-style",
  "Dote de don épico": "epic-boon",
};

/** Trait IDs, keyed by species ID and the Spanish name of the trait. */
export const TRAIT_IDS: Record<string, Record<string, string>> = {
  dragonborn: {
    "Linaje dracónico": "draconic-ancestry",
    "Ataque de aliento": "breath-weapon",
    "Resistencia al daño": "damage-resistance",
    "Visión en la oscuridad": "darkvision",
    "Vuelo dracónico": "draconic-flight",
  },
  elf: {
    "Linaje élfico": "elven-lineage",
    "Linaje feérico": "fey-ancestry",
    "Sentidos agudos": "keen-senses",
    Trance: "trance",
    "Visión en la oscuridad": "darkvision",
  },
  dwarf: {
    "Afinidad con la piedra": "stonecunning",
    "Aguante enano": "dwarven-toughness",
    "Resistencia enana": "dwarven-resilience",
    "Visión en la oscuridad": "darkvision",
  },
  gnome: {
    "Astucia gnoma": "gnomish-cunning",
    "Linaje gnomo": "gnomish-lineage",
    "Gnomo de las rocas": "rock-gnome",
    "Gnomo de los bosques": "forest-gnome",
    "Visión en la oscuridad": "darkvision",
  },
  goliath: {
    "Constitución poderosa": "powerful-build",
    "Forma grande": "large-form",
    "Linaje gigante": "giant-ancestry",
    "Abrasión del fuego (gigante de fuego)": "fires-burn",
    "Caída de las colinas (gigante de las colinas)": "hills-tumble",
    "Excursión de las nubes (gigante de las nubes)": "clouds-jaunt",
    "Frío de la escarcha (gigante de escarcha)": "frosts-chill",
    "Resistencia de la piedra (gigante de piedra)": "stones-endurance",
    "Trueno de la tormenta (gigante de las tormentas)": "storms-thunder",
  },
  human: {
    Diestro: "skillful",
    Ingenioso: "resourceful",
    Versátil: "versatile",
  },
  halfling: {
    "Agilidad de mediano": "halfling-nimbleness",
    Fortuna: "luck",
    "Sigiloso por naturaleza": "naturally-stealthy",
    Valiente: "brave",
  },
  orc: {
    "Aguante incansable": "relentless-endurance",
    "Descarga de adrenalina": "adrenaline-rush",
    "Visión en la oscuridad": "darkvision",
  },
  tiefling: {
    "Legado infernal": "fiendish-legacy",
    "Presencia sobrenatural": "otherworldly-presence",
    "Visión en la oscuridad": "darkvision",
  },
};

const ABILITY_IDS: Record<string, Ability> = {
  Fuerza: "str",
  Destreza: "dex",
  Constitución: "con",
  Inteligencia: "int",
  Sabiduría: "wis",
  Carisma: "cha",
};

/** The 18 skills, by their Spanish name. */
export const SKILL_IDS: Record<string, string> = {
  Acrobacias: "acrobatics",
  "Conocimiento arcano": "arcana",
  Atletismo: "athletics",
  Engaño: "deception",
  Historia: "history",
  Interpretación: "performance",
  Intimidación: "intimidation",
  Investigación: "investigation",
  "Juego de manos": "sleight-of-hand",
  Medicina: "medicine",
  Naturaleza: "nature",
  Percepción: "perception",
  Perspicacia: "insight",
  Persuasión: "persuasion",
  Religión: "religion",
  Sigilo: "stealth",
  Supervivencia: "survival",
  "Trato con animales": "animal-handling",
};

export interface OriginsImport {
  backgrounds: Background[];
  species: Species[];
  feats: Feat[];
  problems: string[];
}

/** Lines of the section between two exact lines of the page range, blanks kept. */
function slice(lines: Line[], from: string, to: string, start = 0): Line[] {
  const a = findLine(lines, from, start);
  const b = findLine(lines, to, a + 1);
  return lines.slice(a + 1, b);
}

/** Splits a section into blocks that start at the lines `isHeading` accepts. */
function blocksOf(
  lines: Line[],
  isHeading: (text: string, next: string) => boolean,
): { heading: string; page: number; lines: Line[] }[] {
  const blocks: { heading: string; page: number; lines: Line[] }[] = [];
  for (const [i, line] of lines.entries()) {
    const text = line.text.trim();
    if (text === "") continue;
    const next =
      lines
        .slice(i + 1)
        .find((l) => l.text.trim() !== "")
        ?.text.trim() ?? "";
    if (isHeading(text, next)) {
      blocks.push({ heading: text, page: line.page, lines: [] });
    } else {
      blocks.at(-1)?.lines.push(line);
    }
  }
  return blocks;
}

const paragraphsOf = (lines: Line[]): string[] =>
  joinParagraphs(lines.map((l) => l.text));

// ----- Backgrounds -----------------------------------------------------------------------

const BG_FIELD =
  /^(Puntuaciones de característica|Dote|Competencias en habilidades|Competencia con herramientas|Equipo):\s*/;

const BG_FIELD_START =
  /(?=(?:Puntuaciones de característica|Dote|Competencias en habilidades|Competencia con herramientas|Equipo): )/;

function importBackgrounds(
  lines: Line[],
  problems: string[],
): { backgrounds: Background[]; featNames: Map<string, string> } {
  const section = slice(
    lines,
    "Descripciones de trasfondos",
    "Especies de personaje",
  );
  const blocks = blocksOf(section, (_t, next) =>
    next.startsWith("Puntuaciones de característica:"),
  );
  const featNames = new Map<string, string>();
  const backgrounds: Background[] = [];
  for (const block of blocks) {
    const id = BACKGROUND_IDS[block.heading];
    if (!id) {
      problems.push(`No ID known for background ${block.heading}`);
      continue;
    }
    // Fields can start in the middle of a line and wrap onto the next one: glue the block
    // and cut it at each field label.
    const fields = new Map<string, string>();
    const joined = block.lines
      .map((l) => l.text.trim())
      .filter(Boolean)
      .join(" ");
    for (const part of joined.split(BG_FIELD_START)) {
      const m = BG_FIELD.exec(part);
      if (m?.[1]) fields.set(m[1], part.slice(m[0].length).trim());
    }
    const need = (key: string): string => {
      const v = fields.get(key);
      if (!v) problems.push(`Background ${block.heading} lacks «${key}»`);
      return v ?? "";
    };
    const abilityScores = need("Puntuaciones de característica")
      .split(/,\s*/)
      .map((name) => {
        const a = ABILITY_IDS[name.trim()];
        if (!a) problems.push(`Unknown ability «${name}» in ${block.heading}`);
        return a;
      })
      .filter((a): a is Ability => a !== undefined);

    const feat =
      /^(.*?)(?: \(([^)]*)\))? \(consulta el capítulo “Dotes”\)$/u.exec(
        need("Dote"),
      );
    const featName = feat?.[1] ?? "";
    const featId = FEAT_IDS[featName];
    if (!featId)
      problems.push(`Unknown feat «${featName}» in ${block.heading}`);
    if (featId) featNames.set(featId, featName);

    const skills = need("Competencias en habilidades")
      .split(/ [ye] /)
      .map((name) => {
        const s = SKILL_IDS[name.trim()];
        if (!s) problems.push(`Unknown skill «${name}» in ${block.heading}`);
        return s;
      })
      .filter((s): s is string => s !== undefined);

    const tool = need("Competencia con herramientas");
    const equipment = need("Equipo");
    const eq = /^elige A o B: \(A\) (.*), o \(B\) (.*)$/.exec(equipment);
    if (!eq) problems.push(`Equipment of ${block.heading} not understood`);
    backgrounds.push({
      type: "background",
      id,
      name: { es: block.heading },
      page: block.page,
      refs: featId ? [`feat/${featId}`] : [],
      abilityScores,
      feat: `feat/${featId ?? "unknown"}`,
      ...(feat?.[2] ? { featNote: { es: `(${feat[2]})` } } : {}),
      skills,
      tool: { es: tool },
      equipment: eq
        ? [
            { option: "A", text: { es: eq[1] ?? "" } },
            { option: "B", text: { es: eq[2] ?? "" } },
          ]
        : [],
    });
  }
  return { backgrounds, featNames };
}

// ----- Species ---------------------------------------------------------------------------

function importSpecies(lines: Line[], problems: string[]): Species[] {
  const section = slice(lines, "Descripciones de las especies", "Dotes");
  const blocks = blocksOf(section, (_t, next) =>
    next.startsWith("Tipo de criatura:"),
  );
  const species: Species[] = [];
  for (const block of blocks) {
    const id = SPECIES_IDS[block.heading];
    if (!id) {
      problems.push(`No ID known for species ${block.heading}`);
      continue;
    }
    const intro = block.lines.findIndex((l) =>
      /^Como .*, tienes (los siguientes|estos) atributos especiales:/.test(
        l.text.trim(),
      ),
    );
    if (intro < 0) {
      problems.push(`Species ${block.heading}: no list of special traits`);
      continue;
    }
    const header = block.lines
      .slice(0, intro)
      .map((l) => l.text.trim())
      .filter(Boolean)
      .join(" ");
    const h = /^Tipo de criatura: (.*?) Tamaño: (.*?) Velocidad: (.*)$/.exec(
      header,
    );
    if (!h) problems.push(`Species ${block.heading}: header not understood`);

    const known = TRAIT_IDS[id] ?? {};
    const isTrait = (name: string) => name in known;
    const paragraphs = splitNamedBlocks(
      paragraphsOf(block.lines.slice(intro)),
      isTrait,
    ).filter((p) => !/^Como .*atributos especiales:$/.test(p));
    const traits: Species["traits"] = [];
    const names = TRAIT_IDS[id] ?? {};
    let open: { name: string; body: string[] } | undefined;
    const close = () => {
      if (!open) return;
      const traitId = names[open.name];
      if (!traitId) {
        problems.push(
          `No ID known for trait «${open.name}» of ${block.heading}`,
        );
      } else {
        const text = applyCorrections(
          `species/${id}`,
          `traits.${traitId}.text.es`,
          open.body.join("\n\n"),
        );
        traits.push({
          id: traitId,
          name: { es: open.name },
          text: { es: text },
        });
      }
      open = undefined;
    };
    for (const paragraph of paragraphs) {
      const name = blockName(paragraph, isTrait);
      if (name) {
        close();
        open = { name, body: [paragraph.slice(name.length + 2)] };
      } else if (open) {
        open.body.push(paragraph);
      } else {
        problems.push(`Species ${block.heading}: text before the first trait`);
      }
    }
    close();
    species.push({
      type: "species",
      id,
      name: { es: block.heading },
      page: block.page,
      refs: [],
      creatureType: { es: h?.[1] ?? "" },
      size: { es: h?.[2] ?? "" },
      speed: { es: h?.[3] ?? "" },
      traits,
    });
  }
  return species;
}

// ----- Feats -----------------------------------------------------------------------------

function importFeats(lines: Line[], problems: string[]): Feat[] {
  const intro = lines.findIndex((l) =>
    l.text.startsWith("Repetible. Las dotes solo se pueden obtener"),
  );
  if (intro < 0) throw new Error("The introduction of the feats moved");
  const start = findLine(lines, "Dotes de origen", intro);
  const section = lines.slice(start + 1);
  const category =
    /^(Dote (?:de origen|general|de estilo de combate|de don épico))(?: \((?:requisitos?): (.*)\))?$/;
  const blocks = blocksOf(section, (_t, next) => category.test(next));
  const feats: Feat[] = [];
  for (const block of blocks) {
    const id = FEAT_IDS[block.heading];
    if (!id) {
      problems.push(`No ID known for feat ${block.heading}`);
      continue;
    }
    const headerIndex = block.lines.findIndex((l) =>
      category.test(l.text.trim()),
    );
    const header = category.exec(block.lines[headerIndex]?.text.trim() ?? "");
    const categoryId = FEAT_CATEGORIES[header?.[1] ?? ""];
    if (!categoryId) {
      problems.push(`Feat ${block.heading}: category not understood`);
      continue;
    }
    const body = block.lines
      .slice(headerIndex + 1)
      // Category headings of the next group («Dotes generales») close the previous feat.
      .filter(
        (l) =>
          !/^Dotes (generales|de estilo de combate|de don épico)$/.test(
            l.text.trim(),
          ),
      );
    const paragraphs = splitNamedBlocks(paragraphsOf(body));
    feats.push({
      type: "feat",
      id,
      name: { es: block.heading },
      page: block.page,
      refs: [],
      category: categoryId,
      ...(header?.[2] ? { prerequisite: { es: header[2] } } : {}),
      text: {
        es: applyCorrections(`feat/${id}`, "text.es", paragraphs.join("\n\n")),
      },
    });
  }
  return feats;
}

/** Entries the printed table of contents lists between two of its lines, with their page. */
export function tocEntries(
  pages: readonly string[],
  from: string,
  to: string,
): Map<string, number> {
  const toc = pages.slice(0, 12).join("\n");
  const a = toc.indexOf(from);
  const b = toc.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error("The table of contents moved");
  const found = new Map<string, number>();
  const row = /(\p{Lu}[\p{L} ]*?)\.{4,}\s*(\d+)/gu;
  for (const m of toc.slice(a, b).matchAll(row)) {
    // The PDF prints «Tief ling» in the index: compare without spaces.
    found.set((m[1] ?? "").replaceAll(" ", ""), Number(m[2]));
  }
  if (found.size === 0)
    throw new Error(`No index rows between ${from} and ${to}`);
  return found;
}

function checkAgainstToc(
  kind: string,
  toc: Map<string, number>,
  entries: readonly { name: { es: string }; page: number }[],
  problems: string[],
): void {
  const got = new Map(
    entries.map((e) => [e.name.es.replaceAll(" ", ""), e.page]),
  );
  for (const [name, page] of toc) {
    if (got.get(name) !== page) {
      problems.push(
        `${kind} «${name}» is in the index on page ${page} but ${got.has(name) ? `imported on page ${got.get(name)}` : "was not imported"}`,
      );
    }
  }
  for (const name of got.keys()) {
    if (!toc.has(name)) problems.push(`${kind} «${name}» is not in the index`);
  }
}

export function importOrigins(pages: readonly string[]): OriginsImport {
  const problems: string[] = [];
  const lines = chapterLines(pages, 89, 96);
  const { backgrounds } = importBackgrounds(lines, problems);
  const species = importSpecies(lines, problems);
  const feats = importFeats(lines, problems);
  // The index lists backgrounds and species but not the individual feats.
  checkAgainstToc(
    "Background",
    tocEntries(pages, "Acólito", "Especies de personaje"),
    backgrounds,
    problems,
  );
  checkAgainstToc(
    "Species",
    tocEntries(pages, "Dracónido", "Dotes"),
    species,
    problems,
  );
  return { backgrounds, species, feats, problems };
}
