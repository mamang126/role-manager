// Compares the words of the rules chapters, as the importer reads them (`pdftotext -table`,
// columns and tables rebuilt), with the words of the same pages in the default text mode.
// Both come from the same PDF, so any word that is lost, repeated or cut in two by the table
// reader shows up as a difference. Run: `bun scripts/check-rules.ts` from this package.
import { readFileSync } from "node:fs";
import { chapterLines } from "./chapter";
import { loadPages } from "./source";

interface Rule {
  name: { es: string };
  category: string;
  text: { es: string };
}

const RANGES: Record<string, [number, number]> = {
  "como-jugar": [5, 20],
  "creacion-de-personajes": [21, 31],
  conjuros: [114, 117],
};

const pages = await loadPages();
const rules = JSON.parse(
  readFileSync(new URL("../content/es/rules.json", import.meta.url), "utf8"),
) as Rule[];
const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const count = (xs: string[]) => {
  const m = new Map<string, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return m;
};

/**
 * The differences that are known and explained. Anything else is a regression.
 * - The title of the chapter, which is not the text of any section.
 * - A header row that a table repeats when a column or a page cuts it: the importer keeps one.
 * - A word that the page break splits in the normal mode («com» «petencia») or that the table
 *   reader joins («explora» «dor»).
 */
const EXPECTED: Record<string, string[]> = {
  "como-jugar": [
    "cómo:-1",
    "jugar:-1",
    "competencia:+1",
    "com:-1",
    "petencia:-1",
  ],
  "creacion-de-personajes": [
    ...["creación:-1", "de:-2", "personajes:-1"],
    ...[
      "clase:-1",
      "característica:-1",
      "preferencia:-1",
      "complejidad:-1",
      "principal:-1",
    ],
    ...[
      "nivel:-1",
      "puntos:-1",
      "experiencia:-1",
      "por:-1",
      "competencia:-1",
      "bonificador:-1",
    ],
    ...["idioma:-2", "bagatela:-4", "1d100:-4"],
    ...[
      "explora:-1",
      "dor:-1",
      "explorador:+1",
      "superviven:-1",
      "cia:-1",
      "supervivencia:+1",
    ],
    ...["hechi:-1", "cero:-1", "hechicero:+1"],
  ],
  conjuros: ["conjuros:-1"],
};

let unexpected = 0;
for (const [category, [first, last]] of Object.entries(RANGES)) {
  const plain = count(
    words(
      chapterLines(pages, first, last)
        .map((l) => l.text)
        .join("\n"),
    ),
  );
  const mine = count(
    words(
      rules
        .filter((r) => r.category === category)
        .map((r) => `${r.name.es}\n${r.text.es}`)
        .join("\n"),
    ),
  );
  const diff: string[] = [];
  for (const k of new Set([...plain.keys(), ...mine.keys()])) {
    const d = (mine.get(k) ?? 0) - (plain.get(k) ?? 0);
    if (d !== 0) diff.push(`${k}:${d > 0 ? "+" : ""}${d}`);
  }
  const expected = new Set(EXPECTED[category] ?? []);
  const surprise = diff.filter((d) => !expected.has(d));
  const missing = [...expected].filter((d) => !diff.includes(d));
  unexpected += surprise.length + missing.length;
  console.log(
    `${category}: ${diff.length} differences, ${surprise.length} unexpected${surprise.length ? `: ${surprise.join(" ")}` : ""}${missing.length ? `; no longer present: ${missing.join(" ")}` : ""}`,
  );
}
process.exit(unexpected > 0 ? 1 : 0);
