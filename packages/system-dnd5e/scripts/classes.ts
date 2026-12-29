import type { Ability, ClassEntry } from "../src/schemas";
import {
  chapterLines,
  findLine,
  joinParagraphs,
  splitNamedBlocks,
  type Line,
} from "./chapter";
import { applyCorrections } from "./corrections";
import { SKILL_IDS, tocEntries } from "./origins";

/*
 * The twelve classes of the SRD (pages 32 to 88). Level 1 in detail: the «Atributos básicos»
 * table and the level 1 features. The tables of higher levels belong to phase 6.
 */

export const CLASS_IDS: Record<string, string> = {
  Bárbaro: "barbarian",
  Bardo: "bard",
  Brujo: "warlock",
  Clérigo: "cleric",
  Druida: "druid",
  Explorador: "ranger",
  Guerrero: "fighter",
  Hechicero: "sorcerer",
  Mago: "wizard",
  Monje: "monk",
  Paladín: "paladin",
  Pícaro: "rogue",
};

/** IDs of the level 1 features, keyed by the Spanish name. */
export const FEATURE_IDS: Record<string, string> = {
  "Defensa sin armadura": "unarmored-defense",
  Furia: "rage",
  "Maestría con armas": "weapon-mastery",
  "Inspiración bárdica": "bardic-inspiration",
  "Lanzamiento de conjuros": "spellcasting",
  "Invocaciones sobrenaturales": "eldritch-invocations",
  "Magia del pacto": "pact-magic",
  "Orden divina": "divine-order",
  Druídico: "druidic",
  "Orden primigenia": "primal-order",
  "Enemigo predilecto": "favored-enemy",
  "Estilo de combate": "fighting-style",
  "Tomar aliento": "second-wind",
  "Hechicería innata": "innate-sorcery",
  "Adepto en rituales": "ritual-adept",
  "Recuperación arcana": "arcane-recovery",
  "Artes marciales": "martial-arts",
  "Imponer las manos": "lay-on-hands",
  "Ataque furtivo": "sneak-attack",
  "Jerga de ladrones": "thieves-cant",
  Pericia: "expertise",
};

export const ABILITIES: Record<string, Ability> = {
  Fuerza: "str",
  Destreza: "dex",
  Constitución: "con",
  Inteligencia: "int",
  Sabiduría: "wis",
  Carisma: "cha",
};

const NUMBERS: Record<string, number> = {
  una: 1,
  uno: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
};

/** Ability IDs in the order the text mentions them. */
function abilitiesIn(text: string): Ability[] {
  const found: { at: number; id: Ability }[] = [];
  for (const [name, id] of Object.entries(ABILITIES)) {
    const at = text.indexOf(name);
    if (at >= 0) found.push({ at, id });
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.id);
}

/**
 * The PDF prints the label of a row of the table in different places: before the value,
 * after it or even inside it. Removes the label word wherever it is.
 */
function stripLabel(segment: string, word: string): string {
  const s = segment.trim();
  if (s.startsWith(`${word} `)) return s.slice(word.length + 1);
  if (s.endsWith(` ${word}`)) return s.slice(0, -(word.length + 1));
  return s.replace(` ${word} `, " ");
}

/** Joins words that the column layout split with a hyphen («pe- sadas»). */
const unsplit = (text: string): string =>
  text.replace(/(\p{L})- (\p{Ll})/gu, "$1$2");

export interface ClassesImport {
  classes: ClassEntry[];
  problems: string[];
}

const STOP =
  /^(Nivel \d+:|Convertirse en |Rasgos de clase de |Subclase de |Lista de conjuros|Opciones de |Atributos básicos)/;

function parseBasics(
  name: string,
  lines: Line[],
  problems: string[],
): {
  hitDie: number;
  primary: string;
  saves: Ability[];
  skills: { count: number; from: string[] };
  weapons: string;
  tools: string | undefined;
  armor: string;
  equipment: { option: string; text: string }[];
} | null {
  const end = lines.findIndex((l) => l.text.trim() === "Equipo inicial");
  if (end < 0) {
    problems.push(`${name}: no «Equipo inicial» row`);
    return null;
  }
  const head = lines
    .slice(0, end)
    .map((l) => l.text.trim())
    .filter((t) => t && !t.startsWith("Rasgos de "))
    .join(" ");
  const equipmentLines: string[] = [];
  for (const l of lines.slice(end + 1)) {
    if (l.text.trim() === "") {
      if (equipmentLines.length > 0) break;
      continue;
    }
    equipmentLines.push(l.text.trim());
  }
  const equip = equipmentLines.join(" ");

  const primary = /Característica principal (.*?) Dado de puntos de/.exec(
    head,
  )?.[1];
  const die = /1d(\d+) por nivel de/.exec(head)?.[1];
  const afterSaves =
    /Competencias en (?!habilidades)(.*?) Competencias en habilidades/.exec(
      head.replace(/^.*?por nivel de \S+(?: golpe)?/, ""),
    )?.[1];
  const skillText = /Competencias en habilidades (.*?) Competencias con /.exec(
    head,
  )?.[1];
  const rest = head.slice(
    head.indexOf("Competencias con ") + "Competencias con ".length,
  );
  const armorAt = rest.indexOf("Entrenamiento con ");
  const beforeArmor = armorAt < 0 ? "" : rest.slice(0, armorAt);
  const armorSeg =
    armorAt < 0 ? "" : rest.slice(armorAt + "Entrenamiento con ".length);
  const [weaponSeg = "", toolSeg] = beforeArmor.split("Competencias con ");

  if (
    !primary ||
    !die ||
    !afterSaves ||
    !skillText ||
    !weaponSeg ||
    !armorSeg
  ) {
    problems.push(
      `${name}: the «Atributos básicos» table was not understood: ${head}`,
    );
    return null;
  }

  const saves = abilitiesIn(afterSaves);
  const skillMatch = /^Elige (\p{L}+)(?::| cualesquiera)(.*)$/u.exec(skillText);
  const count = NUMBERS[skillMatch?.[1] ?? ""];
  if (!skillMatch || count === undefined) {
    problems.push(`${name}: skills not understood: ${skillText}`);
    return null;
  }
  const from: string[] = [];
  if (!skillText.includes("cualesquiera")) {
    for (const part of (skillMatch[2] ?? "").split(/,\s*| o /)) {
      const id = SKILL_IDS[part.trim()];
      if (!id) problems.push(`${name}: unknown skill «${part}»`);
      else from.push(id);
    }
  }

  return {
    hitDie: Number(die),
    primary,
    saves,
    skills: { count, from },
    weapons: unsplit(stripLabel(weaponSeg, "armas")),
    tools:
      toolSeg === undefined ? undefined : stripLabel(toolSeg, "herramientas"),
    armor: unsplit(stripLabel(armorSeg, "armaduras")),
    equipment: [
      ...equip.matchAll(/\(([ABC])\) (.*?)(?=(?:,? o|;) \([ABC]\)|$)/g),
    ].map((m) => ({
      option: m[1] ?? "",
      text: (m[2] ?? "").replace(/[;,]\s*$/, ""),
    })),
  };
}

function weaponIds(text: string): string[] {
  const ids: string[] = [];
  if (text.includes("sencillas")) ids.push("simple");
  if (text.includes("marciales")) {
    ids.push(text.includes("propiedad") ? "martial-restricted" : "martial");
  }
  return ids;
}

function armorIds(text: string): string[] {
  const ids: string[] = [];
  for (const [word, id] of [
    ["ligeras", "light"],
    ["medias", "medium"],
    ["pesadas", "heavy"],
    ["escudos", "shield"],
  ] as const) {
    if (text.includes(word)) ids.push(id);
  }
  return ids;
}

/** A long line with sentences, not a row of numbers or a list of feature names. */
function isProse(text: string): boolean {
  if (text.length < 60 || !/[.:]/.test(text)) return false;
  const words = text.split(/\s+/);
  const numeric = words.filter((w) => /^[\d+—-]+$/.test(w)).length;
  return numeric / words.length < 0.3;
}

function level1Features(
  lines: Line[],
  className: string,
  classId: string,
  problems: string[],
): ClassEntry["features"] {
  const features: ClassEntry["features"] = [];
  for (const [i, line] of lines.entries()) {
    const m = /^Nivel 1: (.+)$/.exec(line.text.trim());
    if (!m?.[1]) continue;
    const name = m[1];
    const id = FEATURE_IDS[name];
    if (!id) {
      problems.push(`${className}: no ID known for feature «${name}»`);
      continue;
    }
    const body: string[] = [];
    // The level table of the class («Rasgos de mago») can sit in the middle of a feature: its
    // cells are short or numeric, so the text resumes at the first line of prose.
    let inTable = false;
    for (const next of lines.slice(i + 1)) {
      const text = next.text.trim();
      if (STOP.test(text)) break;
      if (/^Rasgos de \p{L}+$/u.test(text)) inTable = true;
      else if (inTable && isProse(text)) inTable = false;
      if (!inTable) body.push(next.text);
    }
    const paragraphs = splitNamedBlocks(joinParagraphs(body)).flatMap((p) =>
      p.split(/ (?=• )/),
    );
    features.push({
      id,
      name: { es: name },
      level: 1,
      text: {
        es: applyCorrections(
          `class/${classId}`,
          `features.${id}.text.es`,
          paragraphs.join("\n\n"),
        ),
      },
    });
  }
  return features;
}

export function importClasses(pages: readonly string[]): ClassesImport {
  const problems: string[] = [];
  const lines = chapterLines(pages, 32, 88);
  const starts = Object.keys(CLASS_IDS).map((name) => ({
    name,
    at: findLine(lines, `Atributos básicos de ${name.toLowerCase()}`),
  }));
  starts.sort((a, b) => a.at - b.at);

  const classes: ClassEntry[] = [];
  for (const [n, start] of starts.entries()) {
    const id = CLASS_IDS[start.name] ?? "";
    const stop = starts[n + 1]?.at ?? lines.length;
    const section = lines.slice(start.at + 1, stop);
    const basics = parseBasics(start.name, section, problems);
    if (!basics) continue;
    const field = (key: string, value: string): string =>
      applyCorrections(`class/${id}`, key, value);
    const primaryText = field("primaryAbilityText.es", basics.primary);
    const weaponText = field("weaponText.es", basics.weapons);
    const armorText = field("armorText.es", basics.armor);
    const features = level1Features(section, start.name, id, problems);
    if (features.length === 0) {
      problems.push(`${start.name}: no level 1 features found`);
    }
    classes.push({
      type: "class",
      id,
      name: { es: start.name },
      page: lines[start.at]?.page ?? 0,
      refs: [],
      hitDie: basics.hitDie,
      primaryAbilities: abilitiesIn(primaryText),
      primaryAbilityText: { es: primaryText },
      savingThrows: basics.saves,
      skillChoices: basics.skills,
      weaponProficiencies: weaponIds(weaponText),
      weaponText: { es: weaponText },
      armorTraining: armorIds(armorText),
      armorText: { es: armorText },
      ...(basics.tools
        ? { toolText: { es: field("toolText.es", basics.tools) } }
        : {}),
      startingEquipment: basics.equipment.map((e) => ({
        option: e.option,
        text: { es: e.text },
      })),
      features,
    });
  }

  // The index lists the classes with their page.
  const toc = tocEntries(pages, "Bárbaro", "Orígenes de personaje");
  for (const entry of classes) {
    const listed = toc.get(entry.name.es);
    if (listed !== entry.page) {
      problems.push(
        `Class «${entry.name.es}» is on page ${listed ?? "?"} in the index but ${entry.page} here`,
      );
    }
  }
  if (classes.length !== Object.keys(CLASS_IDS).length) {
    problems.push(`Expected 12 classes, got ${classes.length}`);
  }
  classes.sort((a, b) => a.name.es.localeCompare(b.name.es, "es"));
  return { classes, problems };
}
