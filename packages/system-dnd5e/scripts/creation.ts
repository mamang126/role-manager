import type {
  CreationData,
  EquipmentOption,
  Lineage,
} from "../src/creation-data";
import type {
  Ability,
  Background,
  ClassEntry,
  Equipment,
  Feat,
  Rule,
  Species,
  Spell,
} from "../src/schemas";
import { ABILITIES } from "./classes";
import { chapterLines, joinParagraphs, type Line } from "./chapter";
import { applyCorrections } from "./corrections";
import { SKILL_IDS } from "./origins";
import { slug } from "./terms";

/*
 * What character creation needs and the entries do not carry as data. Everything comes from
 * the PDF: the class tables (table mode), the texts already imported and pages 40 to 44 and
 * 97 to 100. Two places that state the same number are compared and a mismatch fails.
 */

export interface CreationInput {
  pages: readonly string[];
  /** Pages 32 to 88 in table mode. */
  classTables: Readonly<Record<number, string>>;
  classes: readonly ClassEntry[];
  backgrounds: readonly Background[];
  species: readonly Species[];
  feats: readonly Feat[];
  spells: readonly Spell[];
  equipment: readonly Equipment[];
  rules: readonly Rule[];
}

/** Columns of each class table after «Rasgos de clase», in the order of the header. */
const COLUMNS: Record<string, string[]> = {
  barbarian: ["rages", "rageDamage", "weaponMastery"],
  bard: ["bardicDie", "cantrips", "preparedSpells", ...slots(9)],
  warlock: ["invocations", "cantrips", "preparedSpells", "spellSlots", "level"],
  cleric: ["channel", "cantrips", "preparedSpells", ...slots(9)],
  druid: ["wildShape", "cantrips", "preparedSpells", ...slots(9)],
  ranger: ["favoredEnemy", "preparedSpells", ...slots(5)],
  fighter: ["secondWind", "weaponMastery"],
  sorcerer: ["points", "cantrips", "preparedSpells", ...slots(9)],
  wizard: ["cantrips", "preparedSpells", ...slots(9)],
  monk: ["martialArts", "focus", "movement"],
  paladin: ["channel", "preparedSpells", ...slots(5)],
  rogue: ["sneakAttack"],
};

function slots(n: number): string[] {
  return [
    "spellSlots",
    ...Array.from({ length: n - 1 }, (_, i) => `slot${i + 2}`),
  ];
}

const WORDS: Record<string, number> = {
  un: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
};

const lower = (s: string) => s.toLocaleLowerCase("es");

function tableRow(
  classTables: CreationInput["classTables"],
  name: string,
  columns: readonly string[],
  problems: string[],
): Record<string, string> {
  const lines = Object.values(classTables)
    .join("\n")
    .replace(/\r/g, "")
    .split("\n");
  // The title can share its line with the text of the other column, after a wide gap.
  const title = new RegExp(
    `^\\s*Rasgos\\s+de\\s+${lower(name)}(\\s{2,}.*)?\\s*$`,
  );
  const start = lines.findIndex((l) => title.test(l));
  const row =
    start < 0
      ? undefined
      : lines.slice(start, start + 14).find((l) => /^\s*1\s+\+2\s{2,}/.test(l));
  const cells =
    row
      ?.trim()
      .split(/\s{2,}/)
      .slice(2) ?? [];
  const values = cells.slice(-columns.length);
  if (
    values.length !== columns.length ||
    !values.every((v) => /^(—|\+?\d+|\d*d\d+)$/.test(v))
  ) {
    problems.push(
      `${name}: level 1 row of the class table not understood: ${row}`,
    );
    return {};
  }
  return Object.fromEntries(columns.map((c, i) => [c, values[i] ?? "—"]));
}

const num = (v: string | undefined) =>
  v === undefined || v === "—" ? 0 : Number(v.replace("+", ""));

/** Rows of a table stored as text (D-53): the lines with «|» under the title. */
function table(text: string, title: string, problems: string[]): string[][] {
  const blocks = text.split("\n\n");
  const at = blocks.findIndex((b) => b.split("\n")[0] === title);
  const body = blocks[at]?.includes("\n") ? blocks[at] : blocks[at + 1];
  if (at < 0 || !body?.includes("|")) {
    problems.push(`Table «${title}» not found`);
    return [];
  }
  const lines = body.split("\n").filter((l) => l.includes("|"));
  return lines.slice(1).map((l) => l.split("|").map((c) => c.trim()));
}

export function importCreation(input: CreationInput): {
  data: CreationData;
  problems: string[];
} {
  const problems: string[] = [];
  const { classes, spells, equipment, rules } = input;

  const spellByName = new Map(spells.map((s) => [lower(s.name.es), s.id]));
  /** IDs of the spells a sentence names, in the order it names them. */
  const spellsIn = (text: string): string[] => {
    const hay = lower(text);
    const found: { at: number; end: number; id: string }[] = [];
    for (const [name, id] of spellByName) {
      const at = hay.search(
        new RegExp(`(?<![\\p{L}])${name}(?![\\p{L}])`, "u"),
      );
      if (at >= 0) found.push({ at, end: at + name.length, id });
    }
    return found
      .filter(
        (f) =>
          !found.some(
            (o) => o !== f && o.at <= f.at && o.end >= f.end && o.id !== f.id,
          ),
      )
      .sort((a, b) => a.at - b.at)
      .map((f) => f.id);
  };

  const creation = rules.find((r) => r.id === "crear-tu-personaje")?.text.es;
  const competence = rules.find((r) => r.id === "competencia")?.text.es;
  if (!creation || !competence) throw new Error("Rules needed are missing");

  const classId = new Map(classes.map((c) => [c.name.es, c.id]));
  const abilityColumns: Ability[] = ["str", "dex", "con", "int", "wis", "cha"];
  const arrays = new Map<string, Record<Ability, number>>();
  for (const [name = "", ...scores] of table(
    creation,
    "Conjunto estándar por clase",
    problems,
  )) {
    arrays.set(
      classId.get(name) ?? name,
      Object.fromEntries(
        abilityColumns.map((a, i) => [a, Number(scores[i])]),
      ) as Record<Ability, number>,
    );
  }

  const summary = new Map<string, { likes: string; complexity: string }>();
  for (const [name = "", likes = "", , complexity = ""] of table(
    creation,
    "Resumen de las clases",
    problems,
  )) {
    summary.set(classId.get(name) ?? name, { likes, complexity });
  }
  const COMPLEXITY = { Baja: "low", Media: "medium", Alta: "high" } as const;

  const hitPoints = new Map<string, number>();
  for (const [names = "", value = ""] of table(
    creation,
    "Puntos de golpe en el nivel 1 por clase",
    problems,
  )) {
    for (const name of names.split(/,\s*| o /)) {
      const found = [...classId].find(([n]) => lower(n) === lower(name));
      if (found) hitPoints.set(found[1], Number.parseInt(value, 10));
      else problems.push(`Hit points: unknown class «${name}»`);
    }
  }

  // ----- Items ------------------------------------------------------------------------
  const singular = (s: string) =>
    slug(s)
      .split("-")
      .map((w) => w.replace(/s$/, ""))
      .join("-");
  const itemByName = new Map(equipment.map((e) => [singular(e.name.es), e.id]));
  const COINS = { pc: "cp", pp: "sp", pe: "ep", po: "gp", ppt: "pp" } as const;

  const parseOption = (
    owner: string,
    option: string,
    text: string,
  ): EquipmentOption => {
    const result: EquipmentOption = { option, items: [], coins: {} };
    for (const part of text.split(/,\s*(?![^()]*\))| y (?![^()]*\))/)) {
      const coin = /^(\d+) (pc|pp|pe|po|ppt)$/.exec(part);
      if (coin) {
        result.coins[COINS[coin[2] as keyof typeof COINS]] = Number(coin[1]);
        continue;
      }
      const m = /^(?:(\d+) )?(.*?)(?: \(([^)]*)\))?$/.exec(part.trim());
      const quantity = Number(m?.[1] ?? 1);
      const name = m?.[2] ?? "";
      const note = m?.[3];
      if (/^herramientas de artesano o instrumento musical/.test(name)) {
        result.items.push({ choice: "artisan-or-instrument", quantity });
      } else if (name === "instrumento musical de tu elección") {
        result.items.push({ choice: "instrument", quantity });
      } else if (name === "juego") {
        result.items.push({ choice: "gaming-set", quantity });
      } else if (name === "libro de conjuros") {
        // Not a row of the equipment tables: the book a wizard writes spells in.
        result.items.push({ id: "book", quantity, note: { es: name } });
      } else if (name === "flechas") {
        result.items.push({ id: "ammunition", quantity, note: { es: name } });
      } else {
        const id = itemByName.get(singular(name));
        if (!id) problems.push(`${owner}: unknown item «${part}»`);
        else {
          result.items.push({
            id,
            quantity,
            ...(note ? { note: { es: note } } : {}),
          });
        }
      }
    }
    return result;
  };

  // ----- Classes ----------------------------------------------------------------------
  const classData: CreationData["classes"] = {};
  for (const c of classes) {
    const row = tableRow(
      input.classTables,
      c.name.es,
      COLUMNS[c.id] ?? [],
      problems,
    );
    const feature = (id: string) =>
      c.features.find((f) => f.id === id)?.text.es;
    const casting = feature("spellcasting") ?? feature("pact-magic") ?? "";

    // The table and the text of the feature must agree.
    const check = (what: string, pattern: RegExp, expected: number) => {
      const said = WORDS[pattern.exec(casting)?.[1] ?? ""];
      if (said !== undefined && said !== expected) {
        problems.push(`${c.id}: ${what}: table ${expected}, text ${said}`);
      }
    };
    check("cantrips", /Conoces (\p{L}+) trucos/u, num(row.cantrips));
    check(
      "prepared spells",
      /elige (\p{L}+) conjuros (?:de |preparados)/u,
      num(row.preparedSpells),
    );

    const mastery =
      WORDS[
        /con (\p{L}+) tipos de armas/u.exec(
          feature("weapon-mastery") ?? "",
        )?.[1] ?? ""
      ];
    if (row.weaponMastery && num(row.weaponMastery) !== mastery) {
      problems.push(`${c.id}: weapon mastery: table and text differ`);
    }

    const sentence = (block: string) =>
      new RegExp(`(?:^|\\n\\n)${block}\\. [\\s\\S]*?(?=\\n\\n|$)`).exec(
        casting,
      )?.[0] ?? "";
    const recommended = (text: string) =>
      spellsIn(/Se recomiendan? ([^.]*)\./.exec(text)?.[1] ?? "");
    const spellbookText = sentence("El libro contiene[^.]*");
    const abilityName = /(\p{L}+) es tu aptitud mágica/u.exec(casting)?.[1];
    const spellbook =
      WORDS[/Empiezas con (\p{L}+) conjuros/u.exec(casting)?.[1] ?? ""] ?? 0;
    const prepared = sentence("Conjuros preparados de nivel 1 y superiores");
    const recommendedSpells = recommended(spellbook ? spellbookText : prepared);
    const recommendedCantrips = recommended(sentence("Trucos"));
    if (casting) {
      if (recommendedCantrips.length !== num(row.cantrips)) {
        problems.push(
          `${c.id}: ${recommendedCantrips.length} recommended cantrips for ${num(row.cantrips)}`,
        );
      }
      const wanted = spellbook || num(row.preparedSpells);
      // The ranger always has «marca del cazador», so its two picks are separate.
      if (recommendedSpells.length !== wanted) {
        problems.push(
          `${c.id}: ${recommendedSpells.length} recommended spells for ${wanted}`,
        );
      }
      if (!abilityName || !ABILITIES[abilityName]) {
        problems.push(`${c.id}: no spellcasting ability`);
      }
    }

    const info = summary.get(c.id);
    const standardArray = arrays.get(c.id);
    const complexity = COMPLEXITY[info?.complexity as keyof typeof COMPLEXITY];
    if (!standardArray || !info || !complexity || !hitPoints.has(c.id)) {
      problems.push(`${c.id}: missing in a table of «Creación de personajes»`);
      continue;
    }
    classData[c.id] = {
      hitPoints: hitPoints.get(c.id) ?? 0,
      cantrips: num(row.cantrips),
      preparedSpells: num(row.preparedSpells),
      spellSlots: num(row.spellSlots),
      spellbook,
      ...(abilityName && ABILITIES[abilityName]
        ? { spellAbility: ABILITIES[abilityName] }
        : {}),
      weaponMastery: mastery ?? 0,
      rages: num(row.rages),
      rageDamage: num(row.rageDamage),
      ...(row.bardicDie ? { bardicDie: row.bardicDie } : {}),
      invocations: num(row.invocations),
      secondWind: num(row.secondWind),
      favoredEnemy: num(row.favoredEnemy),
      ...(row.sneakAttack ? { sneakAttack: row.sneakAttack } : {}),
      ...(row.martialArts ? { martialArts: row.martialArts } : {}),
      recommendedCantrips,
      recommendedSpells,
      standardArray,
      likes: { es: info.likes },
      complexity,
      equipment: c.startingEquipment.map((e) =>
        parseOption(c.id, e.option, e.text.es),
      ),
    };
  }

  // ----- Creation tables --------------------------------------------------------------
  const scoresText = /características: ([\d, y]+)\./.exec(creation)?.[1] ?? "";
  const standardScores = (scoresText.match(/\d+/g) ?? []).map(Number);
  const points = Number(
    /Tienes (\d+) puntos para invertir/.exec(creation)?.[1],
  );
  const costs: Record<string, number> = {};
  for (const [a = "", b = "", c = "", d = ""] of table(
    creation,
    "Costes en puntos de las puntuaciones de característica",
    problems,
  )) {
    costs[a] = Number(b);
    costs[c] = Number(d);
  }
  const range = (text: string) => {
    const [from = 0, to] = text.split("–").map((n) => Number(n.trim()));
    return { from, to: to ?? from };
  };
  const signed = (text: string) => Number(text.replace("−", "-"));
  const modifiers = table(
    creation,
    "Puntuaciones de característica y modificadores",
    problems,
  )
    .flatMap(([a = "", b = "", c = "", d = ""]) => [
      { ...range(a), modifier: signed(b) },
      { ...range(c), modifier: signed(d) },
    ])
    .sort((a, b) => a.from - b.from);
  const proficiencyBonus = Number(
    /que es de \+(\d+) para un personaje de nivel 1/.exec(creation)?.[1],
  );

  const skills: CreationData["skills"] = {};
  const skillUses: CreationData["skillUses"] = {};
  for (const [name = "", ability = "", uses = ""] of table(
    competence,
    "Habilidades",
    problems,
  )) {
    const id = SKILL_IDS[name];
    const a = ABILITIES[ability];
    if (id && a) {
      skills[id] = a;
      skillUses[id] = { es: uses };
    } else problems.push(`Skills table: «${name} | ${ability}» not understood`);
  }
  if (Object.keys(skills).length !== Object.keys(SKILL_IDS).length) {
    problems.push(`Skills table: ${Object.keys(skills).length} rows`);
  }

  const languageList = (rows: string[]) =>
    rows
      .map((n) => n.replace(/\*$/, ""))
      .filter((n) => n !== "")
      .map((n) => ({ id: slug(n), name: { es: n } }));
  const languages = {
    standard: languageList(
      table(creation, "Idiomas estándar", problems).map((r) => r[1] ?? ""),
    ),
    rare: languageList(table(creation, "Idiomas inusuales", problems).flat()),
  };

  const alignments = [
    ...creation.matchAll(
      /(?:^|\n\n)((?:Legal|Neutral|Caótico)(?: (?:bueno|neutral|malvado))?) \(([A-Z]{1,2})\)\. ([^\n]+)/g,
    ),
  ].map((m) => ({
    id: slug(m[1] ?? ""),
    name: { es: m[1] ?? "" },
    abbreviation: m[2] ?? "",
    text: { es: m[3] ?? "" },
  }));
  if (alignments.length !== 9) {
    problems.push(`Expected 9 alignments, got ${alignments.length}`);
  }

  const backgroundByAbility = {} as CreationData["backgroundByAbility"];
  for (const [ability = "", background = ""] of table(
    creation,
    "Puntuaciones de característica y trasfondos",
    problems,
  )) {
    const a = ABILITIES[ability];
    const b = input.backgrounds.find((x) => x.name.es === background);
    if (a && b) backgroundByAbility[a] = b.id;
    else problems.push(`Background table: «${ability} | ${background}»`);
  }

  const backgrounds: CreationData["backgrounds"] = {};
  for (const b of input.backgrounds) {
    backgrounds[b.id] = {
      equipment: b.equipment.map((e) => parseOption(b.id, e.option, e.text.es)),
    };
  }

  // ----- Species ----------------------------------------------------------------------
  const species: CreationData["species"] = {};
  for (const s of input.species) {
    const trait = (id: string) => s.traits.find((t) => t.id === id);
    let lineages: Lineage[] = [];
    const rows = (id: string, title: string) =>
      table(trait(id)?.text.es ?? "", title, problems);
    const lineage = (name: string, text: string): Lineage => ({
      id: slug(name),
      name: { es: name },
      text: { es: text },
      cantrips: [],
      spells: [],
    });
    if (s.id === "elf" || s.id === "tiefling") {
      const source =
        s.id === "elf"
          ? rows("elven-lineage", "Linajes élficos")
          : rows("fiendish-legacy", "Legados infernales");
      lineages = source.map(([name = "", first = ""]) => {
        const l = lineage(name, first);
        l.cantrips = spellsIn(
          /(?:el|El) truco [^.]*/.exec(first)?.[0] ?? "",
        ).slice(0, 1);
        const speed = /velocidad aumenta a ([\d,]+ m)/.exec(first)?.[1];
        const sight = /visión en la oscuridad aumenta a ([\d,]+ m)/.exec(
          first,
        )?.[1];
        const resist = /resistencia al daño (?:de )?(\p{L}+)/u.exec(first)?.[1];
        if (speed) l.speed = { es: speed };
        if (sight) l.darkvision = { es: sight };
        if (resist) l.resistance = { es: resist };
        if (l.cantrips.length !== 1) {
          problems.push(`${s.id}/${l.id}: cantrip not found`);
        }
        return l;
      });
    } else if (s.id === "dragonborn") {
      lineages = rows("draconic-ancestry", "Ancestros dracónicos").map(
        ([name = "", damage = ""]) => ({
          ...lineage(name, damage),
          resistance: { es: damage },
        }),
      );
    } else if (s.id === "gnome") {
      lineages = ["forest-gnome", "rock-gnome"].map((id) => {
        const t = trait(id);
        const text = t?.text.es ?? "";
        return {
          id,
          name: { es: t?.name.es ?? "" },
          text: { es: text },
          cantrips: spellsIn(
            /Conoces (?:el|los) trucos? [^.]*/.exec(text)?.[0] ?? "",
          ),
          spells: spellsIn(/tienes el conjuro [^.]*/.exec(text)?.[0] ?? ""),
        };
      });
    } else if (s.id === "goliath") {
      lineages = [
        "fires-burn",
        "frosts-chill",
        "hills-tumble",
        "stones-endurance",
        "storms-thunder",
        "clouds-jaunt",
      ].map((id) => {
        const t = trait(id);
        if (!t) problems.push(`goliath: trait ${id} missing`);
        return {
          id,
          name: { es: t?.name.es ?? "?" },
          text: { es: t?.text.es ?? "?" },
          cantrips: [],
          spells: [],
        };
      });
    }
    const sizes: ("small" | "medium")[] = [];
    if (/Pequeño/.test(s.size.es)) sizes.push("small");
    if (/Mediano/.test(s.size.es)) sizes.push("medium");
    species[s.id] = {
      speed: Number(s.speed.es.replace(" m", "").replace(",", ".")),
      sizes,
      lineages,
    };
  }

  // ----- Tools ------------------------------------------------------------------------
  const variants = (id: string) => {
    const text = equipment.find((e) => e.id === id)?.text?.es ?? "";
    const list = /Variantes: (.*)$/m.exec(text)?.[1] ?? "";
    return [...list.matchAll(/([^,()]+) \([^)]*\)(?:, )?/g)].map((m) => {
      const name = (m[1] ?? "").trim();
      return { id: slug(name), name: { es: name } };
    });
  };
  const flat = chapterLines(input.pages, 97, 109)
    .map((l) => l.text.trim())
    .join("\n");
  const from = flat.indexOf("\nHerramientas de artesano\n");
  const to = flat.indexOf("\nOtras herramientas\n");
  const artisanText =
    from >= 0 && to > from ? flat.slice(from, to).replace(/\s+/g, " ") : "";
  const artisan = equipment
    .filter((e) => e.kind === "tool" && artisanText.includes(`${e.name.es} (`))
    .map((e) => e.id);
  if (artisan.length === 0) problems.push("No artisan's tools found");

  // ----- Recommendations --------------------------------------------------------------
  const style = /Se recomienda (\p{L}[^.]*)\./u.exec(
    classes
      .find((c) => c.id === "fighter")
      ?.features.find((f) => f.id === "fighting-style")?.text.es ?? "",
  )?.[1];
  const expertiseText =
    /Se recomiendan (.*?) si eres competente/.exec(
      classes
        .find((c) => c.id === "rogue")
        ?.features.find((f) => f.id === "expertise")?.text.es ?? "",
    )?.[1] ?? "";
  const humanFeat = /Se recomienda (\p{L}+)\./u.exec(
    input.species
      .find((s) => s.id === "human")
      ?.traits.find((t) => t.id === "versatile")?.text.es ?? "",
  )?.[1];
  const featId = (name: string | undefined) =>
    input.feats.find((f) => f.name.es === name)?.id ?? "";

  return {
    data: {
      proficiencyBonus,
      standardScores,
      pointBuy: { points, costs },
      modifiers,
      skills,
      skillUses,
      classes: classData,
      backgrounds,
      backgroundByAbility,
      species,
      languages,
      alignments,
      tools: {
        instruments: variants("musical-instrument"),
        gamingSets: variants("gaming-set"),
        artisan,
      },
      recommendations: {
        fightingStyle: featId(style),
        expertise: expertiseText.split(" y ").map((n) => SKILL_IDS[n] ?? ""),
        humanFeat: featId(humanFeat),
      },
    },
    problems,
  };
}

// ----- Extra rules: weapon properties, masteries and invocations --------------------------

/** Headings of pages 97 to 98, and of the invocation options on pages 42 to 44. */
const PROPERTIES = [
  "A dos manos",
  "Alcance",
  "Arrojadiza",
  "Gran alcance",
  "Ligera",
  "Munición",
  "Pesada",
  "Recarga",
  "Sutil",
  "Versátil",
];
const MASTERIES = [
  "Debilitar",
  "Derribar",
  "Empujar",
  "Hender",
  "Mellar",
  "Molestar",
  "Ralentizar",
  "Rozar",
];

function rule(name: string, category: string, lines: readonly Line[]): Rule {
  const id = slug(name);
  return {
    type: "rule",
    id,
    name: { es: name },
    category,
    page: lines[0]?.page ?? 0,
    refs: [],
    text: {
      es: applyCorrections(
        `rule/${id}`,
        "text.es",
        joinParagraphs(lines.slice(1).map((l) => l.text)).join("\n\n"),
      ),
    },
  };
}

/** Cuts the lines at each heading; a section ends at the next heading or at `stop`. */
function sections(
  lines: readonly Line[],
  from: number,
  headings: readonly string[],
  stop: readonly string[],
  category: string,
  problems: string[],
): Rule[] {
  const out: Rule[] = [];
  const all = [...headings, ...stop];
  for (const heading of headings) {
    const at = lines.findIndex(
      (l, i) => i >= from && l.text.trim() === heading,
    );
    if (at < 0) {
      problems.push(`${category}: heading «${heading}» not found`);
      continue;
    }
    let end = at + 1;
    while (end < lines.length && !all.includes(lines[end]?.text.trim() ?? "")) {
      end++;
    }
    out.push(rule(heading, category, lines.slice(at, end)));
  }
  return out;
}

export function importExtraRules(pages: readonly string[]): {
  rules: Rule[];
  problems: string[];
} {
  const problems: string[] = [];
  const weapons = chapterLines(pages, 97, 98);
  const at = (text: string) => weapons.findIndex((l) => l.text.trim() === text);
  const properties = sections(
    weapons,
    at("Propiedades"),
    PROPERTIES,
    ["Propiedades de maestría"],
    "propiedades-de-armas",
    problems,
  );
  const masteries = sections(
    weapons,
    at("Propiedades de maestría"),
    MASTERIES,
    ["Armas", "Armas improvisadas"],
    "maestrias-de-armas",
    problems,
  );

  const warlock = chapterLines(pages, 42, 45);
  const from = warlock.findIndex(
    (l) => l.text.trim() === "Opciones de invocación sobrenatural",
  );
  const to = warlock.findIndex(
    (l, i) => i > from && l.text.trim() === "Lista de conjuros de brujo",
  );
  const body = warlock.slice(from + 2, to);
  // A title is a short line without punctuation that a blank line or the previous
  // paragraph precedes, followed by prose or by «Requisitos:».
  const titles: number[] = [];
  body.forEach((line, i) => {
    const t = line.text.trim();
    const next = body
      .slice(i + 1)
      .find((l) => l.text.trim() !== "")
      ?.text.trim();
    const previous = body
      .slice(0, i)
      .reverse()
      .find((l) => l.text.trim() !== "")
      ?.text.trim();
    if (
      /^\p{Lu}[\p{L} ]{4,45}$/u.test(t) &&
      next !== undefined &&
      /^\p{Lu}/u.test(next) &&
      (previous === undefined || /[.!?)]$/.test(previous))
    ) {
      titles.push(i);
    }
  });
  const invocations: Rule[] = [];
  titles.forEach((start, n) => {
    const block = body.slice(start, titles[n + 1] ?? body.length);
    // Level 1 characters can only take the ones without requirements.
    if (block.some((l) => l.text.trim().startsWith("Requisitos:"))) return;
    invocations.push(rule(block[0]?.text.trim() ?? "", "invocaciones", block));
  });
  if (from < 0 || to < 0 || invocations.length < 2) {
    problems.push(`Invocations: ${invocations.length} found`);
  }
  return { rules: [...properties, ...masteries, ...invocations], problems };
}
