import type { Rule } from "../src/schemas";
import { cleanPage } from "./clean";
import { chapterItems, type Item } from "./columns";
import { applyCorrections } from "./corrections";
import { joinParagraphs } from "./glossary";
import { slug } from "./terms";

/** Chapters of the SRD that the manual imports as rules, with the pages they cover. */
const CHAPTERS = [
  { category: "como-jugar", title: "Cómo jugar", first: 5, last: 20 },
  {
    category: "creacion-de-personajes",
    title: "Creación de personajes",
    first: 21,
    last: 31,
  },
  { category: "conjuros", title: "Conjuros", first: 114, last: 117 },
] as const;

interface IndexRow {
  name: string;
  page: number;
}

/** Rows of the table of contents («Las pruebas con d20 .... 6»), in the order of the PDF. */
export function indexRows(pages: readonly string[]): IndexRow[] {
  const toc = pages.slice(0, 12).join("\n");
  const start = toc.indexOf("Cómo jugar....");
  if (start < 0) throw new Error("The table of contents moved");
  const rows: IndexRow[] = [];
  for (const m of toc
    .slice(start)
    .matchAll(/(\p{Lu}[^.]*?)\s*\.{4,}\s*(\d+)/gu)) {
    rows.push({
      name: (m[1] ?? "").replace(/\s+/g, " "),
      page: Number(m[2]),
    });
  }
  return rows;
}

/** A heading that wraps onto two lines («Comenzar en niveles» / «superiores») becomes one. */
function mergeWrappedHeadings(items: Item[], names: readonly string[]): Item[] {
  const out: Item[] = [];
  for (const it of items) {
    const last = out.at(-1);
    if (
      it.kind === "line" &&
      last?.kind === "line" &&
      last.page === it.page &&
      names.includes(`${last.text} ${it.text}`)
    ) {
      last.text = `${last.text} ${it.text}`;
      continue;
    }
    out.push(it);
  }
  return out;
}

/** Plain text of the items of a section: paragraphs, and tables as rows (D-53). */
function sectionText(items: readonly Item[]): string {
  const blocks: string[] = [];
  let buffer: string[] = [];
  const flush = () => {
    if (buffer.length > 0) {
      const cleaned = cleanPage(buffer.join("\n")).split("\n");
      blocks.push(...joinParagraphs(cleaned, true));
    }
    buffer = [];
  };
  let previousTable: string[][] | undefined;
  for (const it of items) {
    if (it.kind === "line") {
      previousTable = undefined;
      buffer.push(it.text);
      continue;
    }
    flush();
    let rows = it.rows;
    // The same table cut by a page or a column repeats its header row.
    const repeated =
      previousTable !== undefined &&
      !it.caption &&
      rows[0]?.join("|") === previousTable[0]?.join("|");
    if (repeated) rows = rows.slice(1);
    const body = rows.map((r) => r.join(" | ")).join("\n");
    if (repeated) {
      blocks[blocks.length - 1] += `\n${body}`;
    } else {
      blocks.push(it.caption ? `${it.caption}\n\n${body}` : body);
    }
    previousTable = it.rows;
  }
  flush();
  return blocks.join("\n\n");
}

export interface RulesImport {
  rules: Rule[];
  problems: string[];
}

export function importRules(
  pages: readonly string[],
  tablePages: Readonly<Record<number, string>>,
): RulesImport {
  const problems: string[] = [];
  const rows = indexRows(pages);
  const rules: Rule[] = [];

  for (const chapter of CHAPTERS) {
    const items = mergeWrappedHeadings(
      chapterItems(tablePages, chapter.first, chapter.last, problems),
      rows.map((r) => r.name),
    );
    const sections = rows.filter(
      (r) =>
        r.page >= chapter.first &&
        r.page <= chapter.last &&
        r.name !== chapter.title &&
        // The index rows of the next chapter start on the next page.
        r.name !== "Creación de personajes",
    );
    if (sections.length === 0) {
      problems.push(`No index rows for the chapter ${chapter.title}`);
      continue;
    }
    // Heading line of each section: the first line with its exact name on its page.
    const starts: number[] = [];
    let cursor = 0;
    for (const s of sections) {
      const at = items.findIndex(
        (it, i) =>
          i >= cursor &&
          it.kind === "line" &&
          it.page === s.page &&
          it.text === s.name,
      );
      if (at < 0) {
        problems.push(`Heading «${s.name}» not found on page ${s.page}`);
        starts.push(-1);
        continue;
      }
      starts.push(at);
      cursor = at + 1;
    }
    const first = starts.find((x) => x >= 0) ?? 0;
    const lost = items
      .slice(0, first)
      .map((it) => (it.kind === "line" ? it.text : "[table]"))
      .filter(
        (t) => t && !chapter.title.startsWith(t) && !chapter.title.endsWith(t),
      );
    if (lost.length > 0) {
      problems.push(
        `Text before the first section of ${chapter.title}: ${lost.join(" ")}`,
      );
    }
    sections.forEach((s, n) => {
      const from = starts[n] ?? -1;
      if (from < 0) return;
      const next = starts.slice(n + 1).find((x) => x >= 0) ?? items.length;
      const body = sectionText(items.slice(from + 1, next));
      const id = slug(s.name);
      const text = applyCorrections(`rule/${id}`, "text.es", body);
      if (rules.some((r) => r.id === id)) {
        problems.push(`Two rules get the ID ${id}`);
      }
      if (text.trim() === "") problems.push(`Rule ${id} has no text`);
      rules.push({
        type: "rule",
        id,
        name: { es: s.name },
        page: s.page,
        refs: [],
        category: chapter.category,
        text: { es: text },
      });
    });
  }
  return { rules, problems };
}
