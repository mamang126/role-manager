// Stat blocks of «Monstruos de la A a la Z» and «Animales» (F5-2). The text comes from
// `pdftotext -raw`, which follows the two columns of these pages in reading order.
import {
  monsterSchema,
  type Monster,
  type MonsterEntry,
} from "../src/monsters";
import { cleanPage } from "./clean";
import { applyCorrections } from "./corrections";

export const BESTIARY = { first: 283, last: 398 } as const;
/** «Índice de perfiles», at the end of the table of contents. */
export const BESTIARY_INDEX = { first: 2, last: 4 } as const;

const ABILITY_IDS = {
  Fuerza: "str",
  Destreza: "dex",
  Constitución: "con",
  Inteligencia: "int",
  Sabiduría: "wis",
  Carisma: "cha",
} as const;
const SHORT_ABILITIES = {
  Fue: "str",
  Des: "dex",
  Con: "con",
  Int: "int",
  Sab: "wis",
  Car: "cha",
} as const;

const SECTIONS = {
  Atributos: "traits",
  Acciones: "actions",
  "Acciones adicionales": "bonusActions",
  Reacciones: "reactions",
  "Acciones legendarias": "legendary",
} as const;
type Section = (typeof SECTIONS)[keyof typeof SECTIONS];

const FIELDS = {
  Habilidades: "skills",
  Vulnerabilidades: "vulnerabilities",
  Resistencias: "resistances",
  Inmunidades: "immunities",
  Equipo: "gear",
  Sentidos: "senses",
  Idiomas: "languages",
  VD: "challenge",
} as const;

/** Headings of the chapter that are not part of any stat block. */
const CHAPTER_HEADINGS = new Set([
  "Monstruos de la A",
  "a la Z",
  "Monstruos de la A a la Z",
  "Animales",
]);

export const monsterId = (name: string): string =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** The names the table of contents lists, with their page. */
export function parseIndex(pages: readonly string[]): Map<string, number> {
  const text = pages.join("\n").replaceAll("\r", "");
  const start = text.indexOf("Índice de\nperfiles");
  const names = new Map<string, number>();
  for (const line of text.slice(start).split("\n")) {
    const match = /^(.+?)\s*\.{2,}\s*(\d{3})\s*$/.exec(line.trim());
    if (match) names.set(match[1]!.trim(), Number(match[2]));
  }
  return names;
}

interface Line {
  text: string;
  page: number;
}

const toNumber = (text: string) => Number(text.replace("−", "-"));

/** Joins wrapped lines; a word split with a hyphen at the end of a line is put back. */
function join(lines: readonly string[]): string {
  let out = "";
  for (const line of lines) {
    if (out === "") out = line;
    else if (/\p{L}-$/u.test(out) && /^\p{Ll}/u.test(line)) {
      out = out.slice(0, -1) + line;
    } else out += ` ${line}`;
  }
  return out;
}

/** A line of the spell list of a spellcaster: «A voluntad: …», «2/día cada uno: …». */
const SPELL_LINE = /^(A voluntad|\d+\/día( cada uno)?):/;

/** «Name.» or «Name (1/día).» at the start of a line: the beginning of an entry. */
const ENTRY_NAME =
  /^(\p{Lu}[^.:;,()\d]{0,60}?(?:\s\([^()]*\))?)\.(?:\s+(?=[\p{Lu}\d¿¡])|$)/u;

function entryName(line: string, next: string | undefined): string | undefined {
  // The parenthesis of a name can be wrapped to the next line.
  const text = /\([^)]*$/.test(line) && next ? join([line, next]) : line;
  const name = ENTRY_NAME.exec(text)?.[1];
  if (!name) return undefined;
  const words = name.replace(/\s\(.*$/, "").split(" ").length;
  return words <= 7 ? name : undefined;
}

/** Splits the lines of a section into entries. */
function splitEntries(lines: readonly string[]): string[][] {
  const entries: string[][] = [];
  let spells = false;
  lines.forEach((line, i) => {
    const previous = lines[i - 1];
    const ended = previous === undefined || /[.!)»”]$/.test(previous) || spells;
    if (ended && entryName(line, lines[i + 1]) !== undefined) {
      entries.push([line]);
      spells = false;
      return;
    }
    if (SPELL_LINE.test(line)) spells = true;
    if (entries.length === 0) entries.push([]);
    entries.at(-1)!.push(line);
  });
  return entries;
}

/** Each spell list line starts its own paragraph; the rest is one flow of text. */
function entryText(lines: readonly string[]): string {
  const paragraphs: string[][] = [[]];
  for (const line of lines) {
    if (SPELL_LINE.test(line)) paragraphs.push([]);
    paragraphs.at(-1)!.push(line);
  }
  return paragraphs
    .filter((p) => p.length > 0)
    .map(join)
    .join("\n");
}

const DAMAGE =
  /(\d+)(?: \((\d+d\d+)(?: ([+−-]) (\d+))?\))? de daño (?:de )?(\p{L}+)/gu;

/** What follows an amount that has a condition or a moment of its own. */
const CONDITIONAL = /^\s*(,\s*)?(si|al principio|al final)\s/;
const IF_ADVANTAGE = /^\s*si la tirada de ataque tenía ventaja/;

/**
 * What the text after «Acierto:» or «Fallo:» rolls. Amounts joined by «más» are one roll;
 * anything else («o», «si…», «más … si…») is another option.
 */
export function parseDamage(text: string): NonNullable<MonsterEntry["damage"]> {
  const out: NonNullable<MonsterEntry["damage"]> = [];
  let end = 0;
  for (const match of text.matchAll(DAMAGE)) {
    const [whole, average = "", dice, sign, flat, type = ""] = match;
    const formula = dice
      ? `${dice}${flat ? `${sign === "+" ? "+" : "-"}${flat}` : ""}`
      : average;
    const previous = out.at(-1);
    const between = text.slice(end, match.index);
    const after = text.slice(match.index + whole.length);
    const joined = /^\s*(,\s*)?más\s+$/.test(between);
    if (previous && joined && !CONDITIONAL.test(after)) {
      previous.formula += `+${formula}`;
      previous.types.push(type);
      previous.average += Number(average);
    } else {
      out.push({
        formula,
        types: [type],
        average: Number(average),
        ...(IF_ADVANTAGE.test(after) ? { ifAdvantage: true as const } : {}),
      });
    }
    end = match.index + whole.length;
  }
  return out;
}

export function parseEntry(lines: readonly string[]): MonsterEntry {
  const full = entryText(lines);
  const name = entryName(full.split("\n")[0]!, undefined) ?? "";
  const text = full.slice(name.length + 1).trim();
  const entry: MonsterEntry = { name, text };
  const attack = /^Tirada de ataque [^:]*: ([+−-]\d+)/.exec(text);
  if (attack) entry.attack = toNumber(attack[1]!);
  const save =
    /Tirada de salvación de (Fuerza|Destreza|Constitución|Inteligencia|Sabiduría|Carisma): CD (\d+)/.exec(
      text,
    );
  if (save) {
    entry.save = {
      ability: ABILITY_IDS[save[1] as keyof typeof ABILITY_IDS],
      dc: Number(save[2]),
    };
  }
  const hit = /(?:Acierto|Fallo): /.exec(text);
  if (hit && (attack || save)) {
    const damage = parseDamage(text.slice(hit.index + hit[0].length));
    if (damage.length > 0) entry.damage = damage;
  }
  return entry;
}

/** One stat block: `lines` go from the line after its name to the last one. */
function parseBlock(
  name: string,
  page: number,
  lines: readonly string[],
  problems: string[],
): Monster | undefined {
  const fail = (what: string) => {
    problems.push(`monster «${name}» (p. ${page}): ${what}`);
    return undefined;
  };
  const armorAt = lines.findIndex((line) => line.startsWith("CA: "));
  const head = /^CA: (\d+)\s+Iniciativa: ([+−-]\d+) \((\d+)\)/.exec(
    lines[armorAt] ?? "",
  );
  if (!head) return fail("no armor class and initiative line");
  const kind = join(lines.slice(0, armorAt));
  const hp = /^PG: (\d+) \(([^)]+)\)/.exec(lines[armorAt + 1] ?? "");
  if (!hp) return fail("no hit points line");

  const sectionAt = lines.findIndex((line) => line in SECTIONS);
  const top = lines.slice(
    armorAt + 2,
    sectionAt < 0 ? lines.length : sectionAt,
  );
  const tableAt = top.findIndex((line) => line.startsWith("MOD."));
  if (tableAt < 0) return fail("no ability table");
  const speed = join(top.slice(0, tableAt)).replace(/^Velocidad: /, "");

  const abilities = {} as Monster["abilities"];
  const table = top.slice(tableAt).join(" ");
  for (const match of table.matchAll(
    // One save is printed without its sign (dragón blanco joven): it is kept as printed.
    /(Fue|Des|Con|Int|Sab|Car) (\d+) ([+−-]\d+) ([+−-]?\d+)/g,
  )) {
    abilities[SHORT_ABILITIES[match[1] as keyof typeof SHORT_ABILITIES]] = {
      score: Number(match[2]),
      modifier: toNumber(match[3]!),
      save: toNumber(match[4]!),
    };
  }

  const fields: Partial<
    Record<(typeof FIELDS)[keyof typeof FIELDS], string[]>
  > = {};
  let field: string[] | undefined;
  for (const line of top.slice(tableAt)) {
    const label = /^([A-Za-z]+): (.*)$/.exec(line);
    if (label && label[1]! in FIELDS) {
      field = fields[FIELDS[label[1] as keyof typeof FIELDS]] = [label[2]!];
    } else field?.push(line);
  }
  const value = (key: keyof typeof fields) =>
    fields[key] ? join(fields[key]) : undefined;
  const challenge = /^(\d+(?:\/\d+)?) \((.*)\)$/.exec(value("challenge") ?? "");
  if (!challenge) return fail("no challenge rating");

  const sections: Partial<Record<Section, string[]>> = {};
  let current: string[] | undefined;
  for (const line of lines.slice(sectionAt < 0 ? lines.length : sectionAt)) {
    if (line in SECTIONS) {
      current = sections[SECTIONS[line as keyof typeof SECTIONS]] = [];
    } else current?.push(line);
  }
  const entries = (section: Section) =>
    splitEntries(sections[section] ?? []).map(parseEntry);

  let legendary: Monster["legendary"];
  if (sections.legendary) {
    const all = sections.legendary;
    const first = all.findIndex(
      (line, i) =>
        i > 0 &&
        /[.)]$/.test(all[i - 1]!) &&
        entryName(line, all[i + 1]) !== undefined,
    );
    legendary = {
      intro: join(all.slice(0, first)),
      actions: splitEntries(all.slice(first)).map(parseEntry),
    };
  }

  const optional = (key: keyof typeof fields) => {
    const text = value(key);
    return text === undefined ? {} : { [key]: text };
  };
  const id = monsterId(name);
  const draft = {
    id,
    name: { es: name },
    page,
    kind,
    armorClass: Number(head[1]),
    initiative: { bonus: toNumber(head[2]!), score: Number(head[3]) },
    hitPoints: { average: Number(hp[1]), formula: hp[2]!.replaceAll("−", "-") },
    speed,
    abilities,
    ...optional("skills"),
    ...optional("vulnerabilities"),
    ...optional("resistances"),
    ...optional("immunities"),
    ...optional("gear"),
    senses: value("senses") ?? "",
    languages: value("languages") ?? "",
    challenge: challenge[1]!,
    challengeDetail: challenge[2]!,
    traits: entries("traits"),
    actions: entries("actions"),
    bonusActions: entries("bonusActions"),
    reactions: entries("reactions"),
    ...(legendary ? { legendary } : {}),
  };
  for (const list of [
    draft.traits,
    draft.actions,
    draft.bonusActions,
    draft.reactions,
    legendary?.actions ?? [],
  ]) {
    for (const entry of list) {
      entry.text = applyCorrections(`monster/${id}`, entry.name, entry.text);
    }
  }
  const parsed = monsterSchema.safeParse(draft);
  if (!parsed.success) {
    return fail(
      parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; "),
    );
  }
  return parsed.data;
}

/** Average of «2d6 + 5» as the book rounds it: down. */
function averageOf(formula: string): number {
  let total = 0;
  for (const [, sign = "", count = "", faces, flat] of formula
    .replace(/\s+/g, "")
    .matchAll(/([+−-]?)(?:(\d+)d(\d+)|(\d+))/g)) {
    const s = sign === "" || sign === "+" ? 1 : -1;
    total += s * (faces ? (Number(count) * (Number(faces) + 1)) / 2 : +flat!);
  }
  return total;
}

/**
 * Checks the numbers against each other, which the PDF lets us do: averages of dice, the
 * modifier of each score and the initiative score. A wrong column shows up here.
 */
export function checkNumbers(monster: Monster): string[] {
  const out: string[] = [];
  const say = (what: string) => out.push(`${monster.id}: ${what}`);
  const { average, formula } = monster.hitPoints;
  if (Math.floor(averageOf(formula)) !== average) {
    say(`hit points ${average} do not match ${formula}`);
  }
  for (const [name, a] of Object.entries(monster.abilities)) {
    if (a.modifier !== Math.floor((a.score - 10) / 2)) {
      say(`${name} ${a.score} has modifier ${a.modifier}`);
    }
  }
  const { bonus, score } = monster.initiative;
  // Advantage or disadvantage on initiative moves the score by 5 (term/iniciativa).
  if (![-5, 0, 5].includes(score - 10 - bonus)) {
    say(`initiative ${bonus} with score ${score}`);
  }
  const all = [
    ...monster.traits,
    ...monster.actions,
    ...monster.bonusActions,
    ...monster.reactions,
    ...(monster.legendary?.actions ?? []),
  ];
  for (const entry of all) {
    for (const d of entry.damage ?? []) {
      // Each amount is rounded on its own before they are added.
      const parts = d.formula.split("+");
      let sum = 0;
      for (let i = 0; i < parts.length; i++) {
        const flat = /d/.test(parts[i]!) && /^\d+$/.test(parts[i + 1] ?? "");
        sum += Math.floor(
          averageOf(flat ? `${parts[i]}+${parts[++i]}` : parts[i]!),
        );
      }
      if (!d.formula.includes("-") && sum !== d.average) {
        say(`«${entry.name}»: ${d.average} does not match ${d.formula}`);
      }
    }
    // An attack in the middle of a text is an entry that was not split off.
    if (/[.)] \p{Lu}[^.:]{0,40}\. Tirada de ataque /u.test(entry.text)) {
      say(`«${entry.name}» swallows another entry`);
    }
  }
  return out;
}

/** `pages[i]` is the page `BESTIARY.first + i`; `index` are the pages of the contents. */
export function importMonsters(
  pages: readonly string[],
  index: readonly string[],
): { monsters: Monster[]; problems: string[] } {
  const problems: string[] = [];
  const names = parseIndex(index);
  const lines: Line[] = pages.flatMap((raw, i) =>
    cleanPage(raw.replaceAll("\r", ""))
      .split("\n")
      .map((text) => ({ text: text.trim(), page: BESTIARY.first + i }))
      .filter((l) => l.text !== "" && !CHAPTER_HEADINGS.has(l.text)),
  );

  // A stat block starts with its name, then its kind (one or two lines), then «CA:».
  const starts: number[] = [];
  lines.forEach((line, i) => {
    if (!line.text.startsWith("CA: ")) return;
    for (let back = 2; back <= 3; back++) {
      if (names.has(lines[i - back]?.text ?? "")) {
        starts.push(i - back);
        return;
      }
    }
    problems.push(
      `monsters: no name of the index before «${line.text}» (p. ${line.page})`,
    );
  });

  const monsters: Monster[] = [];
  starts.forEach((start, n) => {
    let end = starts[n + 1] ?? lines.length;
    // The heading of the family of the next block («Dragones negros»), if it has one.
    while (end > start && isFamilyHeading(lines[end - 1]!.text)) end--;
    const { text: name, page } = lines[start]!;
    const monster = parseBlock(
      name,
      page,
      lines.slice(start + 1, end).map((l) => l.text),
      problems,
    );
    if (monster) {
      monsters.push(monster);
      problems.push(...checkNumbers(monster));
    }
  });

  const found = new Set(monsters.map((m) => m.name.es));
  for (const name of names.keys()) {
    if (!found.has(name)) problems.push(`monsters: «${name}» was not imported`);
  }
  for (const m of monsters) {
    if (names.get(m.name.es) !== m.page) {
      problems.push(
        `monsters: «${m.name.es}» is on p. ${m.page}, the index says ${names.get(m.name.es)}`,
      );
    }
  }
  if (new Set(monsters.map((m) => m.id)).size !== monsters.length) {
    problems.push("monsters: two of them have the same id");
  }
  monsters.sort((a, b) => a.id.localeCompare(b.id));
  return { monsters, problems };
}

/** A short line with no punctuation at all: not the end of a sentence nor a field. */
function isFamilyHeading(line: string): boolean {
  return /^\p{Lu}[\p{L} ]{1,40}$/u.test(line) && !(line in SECTIONS);
}
