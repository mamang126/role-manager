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

let total = 0;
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
  total += diff.length;
  console.log(`${category}: ${diff.length} differences ${diff.join(" ")}`);
}
process.exit(total > 0 ? 1 : 0);
