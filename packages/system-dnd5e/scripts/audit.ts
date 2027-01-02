// Audit of the imported content against the text of the PDF (F2-10). Every string of every
// entry is cut into pieces of 30 letters and digits, and each piece must appear in the text of
// the entry's pages in the default text mode. Spaces, hyphens and case do not matter, so a
// word that the layout splits does not hide a difference, but a changed, lost or misplaced
// word does. Tables are checked cell by cell, because the default mode loses their rows.
// Run from this package: `bun scripts/audit.ts [type]`. Exits 1 if any piece is missing.
import { readFileSync, readdirSync } from "node:fs";
import { cleanPage } from "./clean";
import { loadPages } from "./source";

const CONTENT = new URL("../content/es/", import.meta.url);
/** Pages after the entry's own page where its text can continue. */
const SPAN: Record<string, number> = {
  class: 6,
  species: 3,
  background: 2,
  feat: 3,
  equipment: 3,
  spell: 2,
  condition: 1,
  term: 2,
  rule: 4,
};
const PIECE = 30;
/** Differences checked by hand against the PDF (F2-10): `type/id|start of the text`. */
const KNOWN = new Set([
  // Table cells that wrap onto two lines, or a typo of the PDF fixed in corrections.json.
  "class/warlock|Armas sencillas",
  "class/fighter|Armaduras ligeras, medias y",
  "class/paladin|Armaduras ligeras, medias y",
  "rule/acciones|Preparar una acción",
  "rule/atacar|Beneficio para el objetivo",
  "rule/atacar|Bonificador de +5 a la CA y a",
  "rule/crear-tu-personaje|Supervivencia",
  "rule/crear-tu-personaje|Destreza y Sabiduría",
  "rule/crear-tu-personaje|Fuerza o Destreza",
  "rule/crear-tu-personaje|Combate sin armas",
  "species/elf|Elfo de los bosques",
  "term/convenciones-del-glosario|Personaje no jugador",
  "term/estudiar|Conocimiento arcano",
  // The list is derived from the hazard list of the PDF by a correction.
  "rule/peligros|Asfixia, Caídas, Deshidrata",
  // A table interrupts the paragraph in the plain text.
  "rule/multiclase|Tu total de dados de golpe es",
  "species/elf|Tu velocidad aumenta a 10,5 m",
  "species/tiefling|Cuando alcanzas los niveles 3",
]);
const ID_LIKE = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)?$/;

const squash = (s: string) =>
  s
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

function leaves(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const v of value) leaves(v, out);
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (k === "id" || k === "type" || k === "refs") continue;
      leaves(v, out);
    }
  }
  return out;
}

const only = process.argv[2];
const pages = await loadPages();
const stripped = pages.map((p) => squash(cleanPage(p)));
let missingTotal = 0;
const byType = new Map<
  string,
  { entries: number; failing: number; pieces: number }
>();

for (const file of readdirSync(CONTENT).filter(
  // Not entries: names of IDs and creation data (audited by its own tests).
  (f) =>
    f.endsWith(".json") && !["vocabulary.json", "creation.json"].includes(f),
)) {
  const entries = JSON.parse(readFileSync(new URL(file, CONTENT), "utf8")) as {
    /** The bestiary has no type: it is not part of the catalog. */
    type?: string;
    id: string;
    page: number;
  }[];
  for (const item of entries) {
    const entry = { ...item, type: item.type ?? "monster" };
    if (only && entry.type !== only) continue;
    const span = SPAN[entry.type] ?? 3;
    const window = stripped
      .slice(Math.max(0, entry.page - 2), entry.page + span)
      .join("");
    const missing: string[] = [];
    for (const leaf of leaves(item)) {
      // Cells of a table and paragraphs are checked on their own.
      for (const part of leaf.split(/\n+| \| /)) {
        // Identifiers and enum values («transmutation», «feat/magic-initiate») are not text.
        if (ID_LIKE.test(part)) continue;
        const tag = `${entry.type}/${entry.id}|${part}`;
        if ([...KNOWN].some((k) => tag.startsWith(k))) continue;
        const s = squash(part);
        if (s.length < 12) continue;
        for (let i = 0; i < s.length; i += PIECE) {
          const piece =
            s.length - i < 12 ? s.slice(-PIECE) : s.slice(i, i + PIECE);
          if (!window.includes(piece)) missing.push(part.slice(0, 100));
        }
      }
    }
    const stat = byType.get(entry.type) ?? {
      entries: 0,
      failing: 0,
      pieces: 0,
    };
    stat.entries++;
    if (missing.length > 0) {
      stat.failing++;
      stat.pieces += missing.length;
      missingTotal += missing.length;
      console.log(
        `${entry.type}/${entry.id} (p. ${entry.page}): ${[...new Set(missing)].map((m) => `«${m}»`).join(" ")}`,
      );
    }
    byType.set(entry.type, stat);
  }
}
for (const [type, s] of byType) {
  console.log(
    `${type}: ${s.entries} entries, ${s.failing} with pieces not found (${s.pieces} pieces)`,
  );
}
process.exit(missingTotal > 0 ? 1 : 0);
