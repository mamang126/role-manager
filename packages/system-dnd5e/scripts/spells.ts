import type { Spell } from "../src/schemas";
import { chapterLines, joinParagraphs, type Line } from "./chapter";
import { CLASS_IDS } from "./classes";
import { applyCorrections } from "./corrections";

/*
 * Spells of level 0 (cantrips) and 1 (SRD 5.2.1, «Descripciones de conjuros», pages 118 to
 * 193). The whole section is read to find where each spell starts and ends, but only
 * the first two levels are written; the rest arrive in a later phase.
 */

export const SCHOOLS: Record<string, string> = {
  abjuración: "abjuration",
  adivinación: "divination",
  conjuración: "conjuration",
  encantamiento: "enchantment",
  evocación: "evocation",
  ilusionismo: "illusion",
  nigromancia: "necromancy",
  transmutación: "transmutation",
};

/** English IDs of the cantrips and level 1 spells, keyed by the Spanish name. */
export const SPELL_IDS: Record<string, string> = {
  // Cantrips
  "Agarre electrizante": "shocking-grasp",
  "Burla dañina": "vicious-mockery",
  "Crear llama": "produce-flame",
  "Descarga de fuego": "fire-bolt",
  "Descarga sobrenatural": "eldritch-blast",
  Elementalismo: "elementalism",
  "Estallido mágico": "sorcerous-burst",
  Guía: "guidance",
  "Ilusión menor": "minor-illusion",
  "Impacto certero": "true-strike",
  "Llama sagrada": "sacred-flame",
  "Luces danzantes": "dancing-lights",
  Luz: "light",
  "Mano de mago": "mage-hand",
  Mensaje: "message",
  "Piedad con los moribundos": "spare-the-dying",
  Prestidigitación: "prestidigitation",
  "Rayo de escarcha": "ray-of-frost",
  Reparar: "mending",
  Resistencia: "resistance",
  "Rociada venenosa": "poison-spray",
  "Saber druídico": "druidcraft",
  "Salpicadura ácida": "acid-splash",
  Shillelagh: "shillelagh",
  Taumaturgia: "thaumaturgy",
  "Toque helado": "chill-touch",
  "Voluta estelar": "starry-wisp",
  // Level 1
  Alarma: "alarm",
  "Armadura de mago": "mage-armor",
  Bendición: "bless",
  "Buenas bayas": "goodberry",
  "Caída de pluma": "feather-fall",
  "Castigo abrasador": "searing-smite",
  "Castigo divino": "divine-smite",
  "Crear o destruir agua": "create-or-destroy-water",
  "Cuchillo de hielo": "ice-knife",
  "Curar heridas": "cure-wounds",
  "Detectar el bien y el mal": "detect-evil-and-good",
  "Detectar magia": "detect-magic",
  "Detectar venenos y enfermedades": "detect-poison-and-disease",
  "Disco flotante": "floating-disk",
  Disfrazarse: "disguise-self",
  Dormir: "sleep",
  "Encantar animal": "animal-friendship",
  "Encontrar familiar": "find-familiar",
  Enmarañar: "entangle",
  "Entender idiomas": "comprehend-languages",
  Escudo: "shield",
  "Escudo de fe": "shield-of-faith",
  "Falsa vida": "false-life",
  "Favor divino": "divine-favor",
  "Fuego feérico": "faerie-fire",
  "Golpe apresador": "ensnaring-strike",
  Grasa: "grease",
  "Hablar con los animales": "speak-with-animals",
  "Hechizar persona": "charm-person",
  Heroísmo: "heroism",
  Identificar: "identify",
  "Imagen silenciosa": "silent-image",
  "Infligir heridas": "inflict-wounds",
  Maleficio: "hex",
  "Manos ardientes": "burning-hands",
  "Marca del cazador": "hunters-mark",
  "Nube de oscurecimiento": "fog-cloud",
  "Ola atronadora": "thunderwave",
  "Orbe cromático": "chromatic-orb",
  "Orden imperiosa": "command",
  "Palabra de curación": "healing-word",
  Perdición: "bane",
  "Protección contra el bien y el mal": "protection-from-evil-and-good",
  "Proyectil mágico": "magic-missile",
  "Purificar comida y bebida": "purify-food-and-drink",
  "Rayo nauseabundo": "ray-of-sickness",
  "Reprensión infernal": "hellish-rebuke",
  "Retirada expeditiva": "expeditious-retreat",
  "Risa horrible": "hideous-laughter",
  "Rociada de color": "color-spray",
  "Saeta guía": "guiding-bolt",
  Salto: "jump",
  Santuario: "sanctuary",
  "Sirviente invisible": "unseen-servant",
  "Susurros discordantes": "dissonant-whispers",
  "Texto ilusorio": "illusory-script",
  "Zancada prodigiosa": "longstrider",
};

const META = /^(?:Truco de (\p{L}+)|(\p{L}+) de nivel (\d)) \((.*)\)$/u;
const HIGHER =
  /^(Con un espacio de conjuro de nivel superior|Mejora de truco)\./;

export interface SpellsImport {
  spells: Spell[];
  /** How many spells the section describes in all, to compare with the class lists. */
  totalInSource: number;
  problems: string[];
}

function parseComponents(text: string): Spell["components"] | undefined {
  const m = /^((?:[VSM](?:, )?)+)(?: \((.*)\))?$/s.exec(text);
  if (!m?.[1]) return undefined;
  const letters = m[1].split(", ");
  return {
    verbal: letters.includes("V"),
    somatic: letters.includes("S"),
    ...(m[2] ? { material: { es: m[2] } } : {}),
  };
}

export function importSpells(pages: readonly string[]): SpellsImport {
  const problems: string[] = [];
  const lines: Line[] = chapterLines(pages, 118, 193);
  const heads: {
    at: number;
    level: number;
    school: string;
    classes: string;
  }[] = [];
  for (const [i, line] of lines.entries()) {
    const m = META.exec(line.text.trim());
    if (!m || i === 0) continue;
    const school = (m[1] ?? m[2] ?? "").toLowerCase();
    heads.push({
      at: i - 1,
      level: m[1] ? 0 : Number(m[3]),
      school,
      classes: m[4] ?? "",
    });
  }

  const classIds = new Map(
    Object.entries(CLASS_IDS).map(([name, id]) => [name.toLowerCase(), id]),
  );
  const spells: Spell[] = [];
  for (const [n, head] of heads.entries()) {
    if (head.level > 1) continue;
    const nameLine = lines[head.at];
    const name = nameLine?.text.trim() ?? "";
    const id = SPELL_IDS[name];
    if (!id) {
      problems.push(`No ID known for spell «${name}» (level ${head.level})`);
      continue;
    }
    const school = SCHOOLS[head.school];
    if (!school) {
      problems.push(`${name}: unknown school «${head.school}»`);
      continue;
    }
    const classes = head.classes.split(/,\s*/).map((c) => {
      const cid = classIds.get(c.trim());
      if (!cid) problems.push(`${name}: unknown class «${c}»`);
      return cid ?? c;
    });

    const end = heads[n + 1]?.at ?? lines.length;
    const body = lines.slice(head.at + 2, end);
    // The casting block runs from «Tiempo de lanzamiento:» to the end of «Duración:».
    const startAt = body.findIndex((l) =>
      l.text.trim().startsWith("Tiempo de lanzamiento:"),
    );
    const durationAt = body.findIndex((l) => l.text.includes("Duración:"));
    if (startAt !== 0 || durationAt < 0) {
      problems.push(`${name}: casting block not found`);
      continue;
    }
    const block = body
      .slice(0, durationAt + 1)
      .map((l) => l.text.trim())
      .join(" ")
      .replace(/\s+/g, " ");
    const cast =
      /^Tiempo de lanzamiento: (.*?) Alcance: (.*?) Componentes: (.*?) Duración: (.*)$/s.exec(
        block,
      );
    const components = cast?.[3] ? parseComponents(cast[3]) : undefined;
    if (!cast?.[1] || !cast[2] || !components || !cast[4]) {
      problems.push(`${name}: casting block not understood: ${block}`);
      continue;
    }

    const paragraphs = joinParagraphs(
      body.slice(durationAt + 1).map((l) => l.text),
    );
    const higher = paragraphs.filter((p) => HIGHER.test(p));
    const rest = paragraphs.filter((p) => !HIGHER.test(p));
    const key = `spell/${id}`;
    spells.push({
      type: "spell",
      id,
      name: { es: name },
      page: nameLine?.page ?? 0,
      refs: [],
      level: head.level,
      school,
      classes,
      castingTime: { es: cast[1] },
      range: { es: cast[2] },
      components,
      duration: { es: cast[4] },
      concentration: /^Concentración/.test(cast[4]),
      ritual: /\britual\b/.test(cast[1]),
      text: { es: applyCorrections(key, "text.es", rest.join("\n\n")) },
      ...(higher.length > 0
        ? {
            higherLevels: {
              es: applyCorrections(key, "higherLevels.es", higher.join("\n\n")),
            },
          }
        : {}),
    });
  }
  // Every spell has exactly one casting block: a spell whose meta line the importer did not
  // recognise would leave a block without a heading.
  const blocks = lines.filter((l) =>
    l.text.trim().startsWith("Tiempo de lanzamiento:"),
  ).length;
  if (blocks !== heads.length) {
    problems.push(
      `${blocks} casting blocks but ${heads.length} spell headings in the source`,
    );
  }
  spells.sort((a, b) => a.name.es.localeCompare(b.name.es, "es"));
  return { spells, totalInSource: heads.length, problems };
}
