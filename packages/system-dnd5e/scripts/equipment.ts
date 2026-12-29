import type { Equipment } from "../src/schemas";
import {
  chapterLines,
  joinParagraphs,
  splitNamedBlocks,
  type Line,
} from "./chapter";
import { applyCorrections } from "./corrections";

/*
 * Equipment (SRD 5.2.1, pages 97 to 109): weapons, armor, tools and adventuring gear.
 * The tables are read in table mode (`pdftotext -table`), where each row stays on one line.
 * Numbers and units become data: `weightKg`, `cost { amount, coin }`. Mounts, vehicles,
 * lifestyle expenses and services are not part of this task.
 */

const FOOTER = /^\d+\s+Documento de referencia del sistema 5\.2\.1$/;

/** The coins as the Spanish SRD abbreviates them, and as the content stores them. */
const COINS: Record<string, "cp" | "sp" | "ep" | "gp" | "pp"> = {
  pc: "cp",
  pp: "sp",
  pe: "ep",
  po: "gp",
  ppt: "pp",
};

export const DAMAGE_TYPES: Record<string, string> = {
  contundente: "bludgeoning",
  cortante: "slashing",
  perforante: "piercing",
};

export const MASTERY_IDS: Record<string, string> = {
  Debilitar: "sap",
  Derribar: "topple",
  Empujar: "push",
  Hender: "cleave",
  Mellar: "nick",
  Molestar: "vex",
  Ralentizar: "slow",
  Rozar: "graze",
};

const WEAPON_IDS: Record<string, string> = {
  Bastón: "quarterstaff",
  Daga: "dagger",
  Garrote: "club",
  "Garrote grande": "greatclub",
  "Hacha de mano": "handaxe",
  Hoz: "sickle",
  Jabalina: "javelin",
  Lanza: "spear",
  "Martillo ligero": "light-hammer",
  Maza: "mace",
  "Arco corto": "shortbow",
  "Ballesta ligera": "light-crossbow",
  Dardo: "dart",
  Honda: "sling",
  Alabarda: "halberd",
  Cimitarra: "scimitar",
  "Espada corta": "shortsword",
  "Espada larga": "longsword",
  Espadón: "greatsword",
  Estoque: "rapier",
  Guja: "glaive",
  "Hacha a dos manos": "greataxe",
  "Hacha de guerra": "battleaxe",
  "Lanza de caballería": "lance",
  Látigo: "whip",
  "Lucero del alba": "morningstar",
  Mangual: "flail",
  "Martillo de guerra": "warhammer",
  "Maza a dos manos": "maul",
  Pica: "pike",
  "Pico de guerra": "war-pick",
  Tridente: "trident",
  "Arco largo": "longbow",
  "Ballesta de mano": "hand-crossbow",
  "Ballesta pesada": "heavy-crossbow",
  Cerbatana: "blowgun",
  Mosquete: "musket",
  Pistola: "pistol",
};

const ARMOR_IDS: Record<string, string> = {
  "Armadura acolchada": "padded-armor",
  "Armadura de cuero": "leather-armor",
  "Armadura de cuero tachonado": "studded-leather-armor",
  "Armadura de pieles": "hide-armor",
  "Camisa de malla": "chain-shirt",
  "Cota de escamas": "scale-mail",
  Coraza: "breastplate",
  "Media armadura": "half-plate-armor",
  "Cota guarnecida": "ring-mail",
  "Cota de malla": "chain-mail",
  "Armadura de bandas": "splint-armor",
  "Armadura de placas": "plate-armor",
  Escudo: "shield",
};

const TOOL_IDS: Record<string, string> = {
  "Herramientas de albañil": "masons-tools",
  "Herramientas de alfarero": "potters-tools",
  "Herramientas de carpintero": "carpenters-tools",
  "Herramientas de cartógrafo": "cartographers-tools",
  "Herramientas de curtidor": "leatherworkers-tools",
  "Herramientas de ebanista": "woodcarvers-tools",
  "Herramientas de herrero": "smiths-tools",
  "Herramientas de joyero": "jewelers-tools",
  "Herramientas de manitas": "tinkers-tools",
  "Herramientas de soplador de vidrio": "glassblowers-tools",
  "Herramientas de tejedor": "weavers-tools",
  "Herramientas de zapatero": "cobblers-tools",
  "Suministros de alquimista": "alchemists-supplies",
  "Suministros de calígrafo": "calligraphers-supplies",
  "Suministros de cervecero": "brewers-supplies",
  "Suministros de pintor": "painters-supplies",
  "Útiles de cocinero": "cooks-utensils",
  "Herramientas de ladrón": "thieves-tools",
  "Herramientas de navegante": "navigators-tools",
  "Instrumento musical": "musical-instrument",
  Juego: "gaming-set",
  "Útiles de envenenador": "poisoners-kit",
  "Útiles de herborista": "herbalism-kit",
  "Útiles para disfrazarse": "disguise-kit",
  "Útiles para falsificar": "forgery-kit",
};

export const GEAR_IDS: Record<string, string> = {
  Abrojos: "caltrops",
  Aceite: "oil",
  Ácido: "acid",
  "Agua bendita": "holy-water",
  Aljaba: "quiver",
  Antitoxina: "antitoxin",
  Antorcha: "torch",
  "Ariete portátil": "portable-ram",
  Barril: "barrel",
  "Bolas de metal": "ball-bearings",
  Bolsa: "pouch",
  "Botella de cristal": "glass-bottle",
  Cadena: "chain",
  Campana: "bell",
  "Canalizador arcano": "arcane-focus",
  "Canalizador druídico": "druidic-focus",
  Cantimplora: "waterskin",
  Catalejo: "spyglass",
  Cerradura: "lock",
  Cesta: "basket",
  Cofre: "chest",
  Cordel: "string",
  Cubo: "bucket",
  Cuerda: "rope",
  Disfraz: "costume",
  Escalera: "ladder",
  Espejo: "mirror",
  Esposas: "manacles",
  "Estuche para mapas o pergaminos": "map-or-scroll-case",
  "Estuche para virotes de ballesta": "crossbow-bolt-case",
  Frasco: "flask",
  "Fuego de alquimista": "alchemists-fire",
  "Garfio de escalada": "grappling-hook",
  Jarro: "jug",
  Lámpara: "lamp",
  Libro: "book",
  "Linterna de ojo de buey": "bullseye-lantern",
  "Linterna sorda": "hooded-lantern",
  Lupa: "magnifying-glass",
  Manta: "blanket",
  Mapa: "map",
  Mochila: "backpack",
  Munición: "ammunition",
  "Olla de hierro": "iron-pot",
  Pala: "shovel",
  Palanqueta: "crowbar",
  Papel: "paper",
  "Paquete de artista": "entertainers-pack",
  "Paquete de diplomático": "diplomats-pack",
  "Paquete de erudito": "scholars-pack",
  "Paquete de explorador": "explorers-pack",
  "Paquete de explorador de mazmorras": "dungeoneers-pack",
  "Paquete de ladrón": "burglars-pack",
  "Paquete de sacerdote": "priests-pack",
  Perfume: "perfume",
  Pergamino: "parchment",
  "Pergamino de conjuro": "spell-scroll",
  Petate: "bedroll",
  Pluma: "pen",
  "Poción de curación": "potion-of-healing",
  Polipasto: "block-and-tackle",
  "Puntas de hierro": "iron-spikes",
  Raciones: "rations",
  Red: "net",
  "Ropas de calidad": "fine-clothes",
  "Ropas de viaje": "travelers-clothes",
  Saco: "sack",
  "Saquito de componentes": "component-pouch",
  "Silbato de supervivencia": "survival-whistle",
  "Símbolo sagrado": "holy-symbol",
  Tienda: "tent",
  Tinta: "ink",
  "Trampa para cazar": "hunting-trap",
  Túnica: "robe",
  "Útiles de escalada": "climbers-kit",
  "Útiles de sanador": "healers-kit",
  Vara: "pole",
  Vela: "candle",
  "Veneno básico": "basic-poison",
  Vial: "vial",
  Yesquero: "tinderbox",
};

const PROPERTY_IDS: [RegExp, string][] = [
  [/^a dos manos/i, "two-handed"],
  [/^arrojadiz[ao]/i, "thrown"],
  [/^gran alcance/i, "reach"],
  [/^ligero|^ligera/i, "light"],
  [/^munición/i, "ammunition"],
  [/^pesad[ao]/i, "heavy"],
  [/^recarga/i, "loading"],
  [/^sutil/i, "finesse"],
  [/^versátil/i, "versatile"],
];

const NUMBER = String.raw`\d+(?:,\d+)?`;
const WEIGHT = String.raw`—|Variable|variable|${NUMBER}\s*(?:kg|g)`;
const PRICE = String.raw`—|Variable|variable|\d+\s*(?:pc|pp|pe|po|ppt)`;
const TAIL = new RegExp(`\\s+(${WEIGHT})\\s+(${PRICE})\\s*$`, "u");

export function parseNumber(text: string): number {
  return Number(text.replace(",", "."));
}

/** «0,5 kg» → 0.5, «125 g» → 0.125, «—» or words → undefined. */
export function parseWeightKg(text: string): number | undefined {
  const m = new RegExp(`^(${NUMBER})\\s*(kg|g)$`).exec(text.trim());
  if (!m?.[1]) return undefined;
  const value = parseNumber(m[1]);
  return m[2] === "g" ? value / 1000 : value;
}

/** «25 po» → { amount: 25, coin: "gp" }. */
export function parseCost(
  text: string,
): { amount: number; coin: "cp" | "sp" | "ep" | "gp" | "pp" } | undefined {
  const m = /^(\d+)\s*(pc|pp|pe|po|ppt)$/.exec(text.trim());
  const coin = COINS[m?.[2] ?? ""];
  if (!m?.[1] || !coin) return undefined;
  return { amount: Number(m[1]), coin };
}

/** Weight and cost fields of an entry, from the two cells of the table. */
function numbers(
  weight: string,
  price: string,
): Pick<Equipment, "weightKg" | "cost" | "costText" | "weightText"> {
  const out: Pick<Equipment, "weightKg" | "cost" | "costText" | "weightText"> =
    {};
  const kg = parseWeightKg(weight);
  if (kg !== undefined) out.weightKg = kg;
  else if (parseWeightKg(weight.replace(/\s*\(.*\)$/, "")) !== undefined) {
    // «2,5 kg (llena)»: the number is data, the note stays as text.
    out.weightKg = parseWeightKg(weight.replace(/\s*\(.*\)$/, ""));
    out.weightText = { es: weight };
  } else if (/^variable$/i.test(weight)) out.weightText = { es: "Variable" };
  const cost = parseCost(price);
  if (cost) out.cost = cost;
  else if (/^variable$/i.test(price)) out.costText = { es: "Variable" };
  return out;
}

/** Splits a property list at the commas that are not inside parentheses. */
function splitProperties(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of text) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function tableLines(page: string | undefined): string[] {
  return (page ?? "")
    .split("\n")
    .map((l) => l.replace(/\s+$/, ""))
    .filter((l) => l.trim() !== "" && !FOOTER.test(l.trim()));
}

export interface EquipmentImport {
  equipment: Equipment[];
  problems: string[];
}

// ----- Weapons ---------------------------------------------------------------------------

function importWeapons(
  page: string | undefined,
  pageNumber: number,
  problems: string[],
): Equipment[] {
  const lines = tableLines(page);
  const start = lines.findIndex((l) =>
    /^\s*Nombre\s+Daño\s+Propiedades/.test(l),
  );
  if (start < 0) {
    problems.push("Weapons table header not found");
    return [];
  }
  const weapons: Equipment[] = [];
  let category: "simple" | "martial" = "simple";
  let melee = true;
  let last: { entry: (typeof weapons)[number]; props: string } | undefined;
  const flush = () => {
    if (last && last.entry.kind === "weapon") {
      last.entry.properties = splitProperties(last.props)
        .filter((p) => p !== "—")
        .map((p) => {
          const id = PROPERTY_IDS.find(([re]) => re.test(p))?.[1];
          if (!id) problems.push(`${last?.entry.id}: unknown property «${p}»`);
          return id ?? "unknown";
        });
      if (last.props !== "—") {
        last.entry.propertiesText = { es: last.props };
      }
    }
    last = undefined;
  };
  for (const line of lines.slice(start + 1)) {
    const heading =
      /^\s*Armas (cuerpo a cuerpo|a distancia) (sencillas|marciales)$/.exec(
        line,
      );
    if (heading) {
      flush();
      melee = heading[1] === "cuerpo a cuerpo";
      category = heading[2] === "sencillas" ? "simple" : "martial";
      continue;
    }
    const tail = new RegExp(
      `^(.*?)\\s+(\\p{L}+)\\s+(${WEIGHT})\\s+(${PRICE})\\s*$`,
      "u",
    ).exec(line);
    if (!tail) {
      // A property list that the table wraps onto a second line.
      if (last) {
        const extra = line.trim();
        last.props = /[-‐]$/.test(last.props)
          ? last.props.slice(0, -1) + extra
          : `${last.props} ${extra}`;
      } else problems.push(`Weapons: line not understood: ${line.trim()}`);
      continue;
    }
    flush();
    const [, head = "", masteryWord = "", weight = "", price = ""] = tail;
    const [name = "", damage = "", ...props] = head.trim().split(/\s{2,}/);
    const id = WEAPON_IDS[name];
    const mastery = MASTERY_IDS[masteryWord];
    const dmg = /^(\d+(?:d\d+)?) (contundente|cortante|perforante)$/.exec(
      damage,
    );
    if (!id || !mastery || !dmg?.[1]) {
      problems.push(
        `Weapon «${name}» not understood (id ${id}, mastery ${masteryWord}, damage ${damage})`,
      );
      continue;
    }
    const entry: Equipment = {
      type: "equipment",
      kind: "weapon",
      id,
      name: { es: name },
      page: pageNumber,
      refs: [],
      category,
      melee,
      damage: { dice: dmg[1], type: DAMAGE_TYPES[dmg[2] ?? ""] ?? "unknown" },
      properties: [],
      mastery,
      ...numbers(weight, price),
    };
    weapons.push(entry);
    last = { entry, props: props.join(" ") };
  }
  flush();
  if (weapons.length !== Object.keys(WEAPON_IDS).length) {
    problems.push(
      `Weapons: ${weapons.length} rows in the table, ${Object.keys(WEAPON_IDS).length} known`,
    );
  }
  return weapons;
}

// ----- Armor -----------------------------------------------------------------------------

function importArmor(
  page: string | undefined,
  pageNumber: number,
  problems: string[],
): Equipment[] {
  const lines = tableLines(page);
  const start = lines.findIndex((l) =>
    /^\s*Armadura\s+Clase de armadura \(CA\)/.test(l),
  );
  if (start < 0) {
    problems.push("Armor table header not found");
    return [];
  }
  const armor: Equipment[] = [];
  let category: "light" | "medium" | "heavy" | "shield" = "light";
  let donning = "";
  for (const line of lines.slice(start + 1)) {
    const heading =
      /^\s*(Armaduras ligeras|Armaduras medias|Armaduras pesadas|Escudos) \((.*)\)$/.exec(
        line,
      );
    if (heading) {
      category = (
        {
          "Armaduras ligeras": "light",
          "Armaduras medias": "medium",
          "Armaduras pesadas": "heavy",
          Escudos: "shield",
        } as const
      )[heading[1] as "Escudos"];
      donning = heading[2] ?? "";
      continue;
    }
    const tail = new RegExp(`^(.*?)${TAIL.source}`, "u").exec(line);
    if (!tail) {
      // The name of a row can wrap onto a second line («tachonado»).
      const previous = armor.at(-1);
      if (previous) previous.name.es += ` ${line.trim()}`;
      continue;
    }
    const [, head = "", weight = "", price = ""] = tail;
    const [name = "", ac = "", strength = "", stealth = ""] = head
      .trim()
      .split(/\s{2,}/);
    armor.push({
      type: "equipment",
      kind: "armor",
      id: "pending",
      name: { es: name },
      page: pageNumber,
      refs: [],
      category,
      armorClass: ac,
      ...(/^Fue (\d+)$/.test(strength)
        ? { strength: Number(strength.slice(4)) }
        : {}),
      stealthDisadvantage: stealth === "Desventaja",
      text: { es: donning },
      ...numbers(weight, price),
    });
    if (strength !== "—" && !/^Fue \d+$/.test(strength)) {
      problems.push(`Armor «${name}»: strength not understood: ${strength}`);
    }
    if (stealth !== "—" && stealth !== "Desventaja") {
      problems.push(`Armor «${name}»: stealth not understood: ${stealth}`);
    }
  }
  for (const a of armor) {
    const id = ARMOR_IDS[a.name.es];
    if (!id) problems.push(`No ID known for armor «${a.name.es}»`);
    a.id = id ?? a.id;
  }
  if (armor.length !== Object.keys(ARMOR_IDS).length) {
    problems.push(
      `Armor: ${armor.length} rows in the table, ${Object.keys(ARMOR_IDS).length} known`,
    );
  }
  return armor;
}

// ----- Tools and gear (descriptions in the running text) ----------------------------------

const HEADING =
  /^(\p{Lu}[^()]{1,50}) \(((?:[^()]*\b(?:pc|pp|pe|po|ppt)\b[^()]*)|variable)\)$/u;

function paragraphsOf(lines: Line[]): string[] {
  return splitNamedBlocks(joinParagraphs(lines.map((l) => l.text)));
}

function importTools(lines: Line[], problems: string[]): Equipment[] {
  const first = lines.findIndex(
    (l) => l.text.trim() === "Herramientas de artesano",
  );
  const last = lines.findIndex(
    (l, i) => i > first && l.text.trim() === "Equipo de aventureros",
  );
  if (first < 0 || last < 0) {
    problems.push("Tools section not found");
    return [];
  }
  const section = lines.slice(first + 1, last);
  const tools: Equipment[] = [];
  const nextNonBlank = (i: number): string =>
    section
      .slice(i + 1)
      .find((l) => l.text.trim() !== "")
      ?.text.trim() ?? "";
  let current: { heading: Line; price: string; body: Line[] } | undefined;
  const flush = () => {
    if (!current) return;
    const name = HEADING.exec(current.heading.text.trim())?.[1] ?? "";
    const id = TOOL_IDS[name];
    if (!id) {
      problems.push(`No ID known for tool «${name}»`);
      current = undefined;
      return;
    }
    // Fields start at a label; the other lines continue the field above.
    const fields: { label: string; value: string }[] = [];
    for (const l of current.body) {
      const text = l.text.replace(/\s+/g, " ").trim();
      if (!text) continue;
      const m =
        /^(Característica|Peso|Utilizar|Fabricar|Variantes): ?(.*)$/.exec(text);
      if (m?.[1]) fields.push({ label: m[1], value: m[2] ?? "" });
      else if (fields.length > 0) {
        const f = fields[fields.length - 1];
        if (f)
          f.value = /-$/.test(f.value)
            ? f.value.slice(0, -1) + text
            : `${f.value} ${text}`;
      } else problems.push(`Tool «${name}»: text before the first field`);
    }
    const weight = fields.find((f) => f.label === "Peso")?.value ?? "—";
    const body = fields
      .filter((f) => f.label !== "Peso")
      .map((f) => `${f.label}: ${f.value}`)
      .join("\n\n");
    tools.push({
      type: "equipment",
      kind: "tool",
      id,
      name: { es: name },
      page: current.heading.page,
      refs: [],
      text: {
        es: applyCorrections(`equipment/${id}`, "text.es", body),
      },
      ...numbers(weight, current.price),
    });
    current = undefined;
  };
  for (const [i, line] of section.entries()) {
    const text = line.text.trim();
    const m = HEADING.exec(text);
    if (m && nextNonBlank(i).startsWith("Característica:")) {
      flush();
      current = { heading: line, price: m[2] ?? "", body: [] };
    } else if (text === "Otras herramientas") {
      flush();
    } else if (current) {
      current.body.push(line);
    }
  }
  flush();
  if (tools.length !== Object.keys(TOOL_IDS).length) {
    problems.push(
      `Tools: ${tools.length} found, ${Object.keys(TOOL_IDS).length} known`,
    );
  }
  return tools;
}

/** The weight and price of every row of the «Equipo de aventureros» table (two columns). */
function gearTable(
  page: string | undefined,
  problems: string[],
): Map<string, { weight: string; price: string }> {
  const rows = new Map<string, { weight: string; price: string }>();
  const lines = (page ?? "").split("\n").filter((l) => l.trim() !== "");
  const header = lines.find((l) => /Objeto\s+Peso\s+Precio/.test(l));
  const second = lines.find((l) => /Equipo de aventureros\s+Objeto/.test(l));
  if (!header || !second) {
    problems.push("Gear table header not found");
    return rows;
  }
  const split = second.indexOf("Objeto");
  const row = new RegExp(
    `^(\\p{L}\\S*(?: \\S+)*?)\\s{2,}(${WEIGHT})\\s+(${PRICE})\\s*$`,
    "u",
  );
  for (const half of [0, 1]) {
    let previous: string | undefined;
    for (const line of lines) {
      if (FOOTER.test(line.trim())) continue;
      const cell = (
        half === 0 ? line.slice(0, split) : line.slice(split)
      ).trim();
      if (!cell || /^Objeto\s+Peso\s+Precio$/.test(cell)) continue;
      if (cell === "Equipo de aventureros") continue;
      const m = row.exec(cell);
      if (m?.[1]) {
        previous = m[1];
        rows.set(previous, { weight: m[2] ?? "", price: m[3] ?? "" });
      } else if (previous && cell.startsWith("(")) {
        const r = rows.get(previous);
        if (r) r.weight += ` ${cell}`;
      } else if (previous) {
        // The name of a row wraps onto a second line.
        const r = rows.get(previous);
        rows.delete(previous);
        previous = `${previous} ${cell}`;
        if (r) rows.set(previous, r);
      }
    }
  }
  return rows;
}

function importGear(
  lines: Line[],
  tablePage: string | undefined,
  problems: string[],
): Equipment[] {
  const first = lines.findIndex(
    (l) => l.text.trim() === "Equipo de aventureros",
  );
  const last = lines.findIndex((l) => l.text.trim() === "Monturas y vehículos");
  if (first < 0 || last < 0) {
    problems.push("Gear section not found");
    return [];
  }
  const table = gearTable(tablePage, problems);
  const section = lines.slice(first + 1, last);
  const nextNonBlank = (i: number): string =>
    section
      .slice(i + 1)
      .find((l) => l.text.trim() !== "")
      ?.text.trim() ?? "";
  const entries: { heading: Line; price: string; body: Line[] }[] = [];
  let skipping = false;
  for (const [i, line] of section.entries()) {
    const text = line.text.trim();
    const m = HEADING.exec(text);
    const isHeading =
      m && !/^[a-z]/.test(nextNonBlank(i)) && nextNonBlank(i).length > 0;
    if (text === "Equipo de aventureros") {
      // The garbled copy of the table: skip it up to the next entry.
      skipping = true;
      continue;
    }
    if (isHeading && m) {
      skipping = false;
      entries.push({ heading: line, price: m[2] ?? "", body: [] });
    } else if (!skipping) {
      entries.at(-1)?.body.push(line);
    }
  }

  const gear: Equipment[] = [];
  const seen = new Set<string>();
  for (const e of entries) {
    const m = HEADING.exec(e.heading.text.trim());
    const name = m?.[1] ?? "";
    const id = GEAR_IDS[name];
    if (!id) {
      problems.push(`No ID known for gear «${name}»`);
      continue;
    }
    seen.add(name);
    const row =
      table.get(name) ??
      [...table.entries()].find(([n]) => n.startsWith(`${name} (`))?.[1];
    if (!row) {
      problems.push(`Gear «${name}» is not in the table`);
      continue;
    }
    const price = e.price.trim();
    const headingCost = parseCost(price);
    const tableCost = parseCost(row.price);
    if (headingCost && tableCost && headingCost.amount !== tableCost.amount) {
      problems.push(
        `Gear «${name}»: price ${price} in the text, ${row.price} in the table`,
      );
    }
    const text = applyCorrections(
      `equipment/${id}`,
      "text.es",
      paragraphsOf(e.body).join("\n\n"),
    );
    gear.push({
      type: "equipment",
      kind: "gear",
      id,
      name: { es: name },
      page: e.heading.page,
      refs: [],
      ...(text ? { text: { es: text } } : {}),
      ...numbers(row.weight, headingCost ? row.price : "Variable"),
      ...(headingCost || /^variable$/i.test(price)
        ? {}
        : { costText: { es: price } }),
    });
  }
  for (const name of Object.keys(GEAR_IDS)) {
    if (!seen.has(name))
      problems.push(`Gear «${name}» is known but has no description`);
  }
  return gear;
}

export function importEquipment(
  pages: readonly string[],
  tablePages: Record<number, string>,
): EquipmentImport {
  const problems: string[] = [];
  const lines = chapterLines(pages, 101, 109);
  const equipment = [
    ...importWeapons(tablePages[99], 99, problems),
    ...importArmor(tablePages[100], 100, problems),
    ...importTools(lines, problems),
    ...importGear(lines, tablePages[103], problems),
  ];
  equipment.sort((a, b) => a.name.es.localeCompare(b.name.es, "es"));
  return { equipment, problems };
}
