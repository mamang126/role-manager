import { cleanPage } from "./clean";

export interface GlossaryEntry {
  /** Heading as written, without the bracketed tag: «Agarrado». */
  heading: string;
  /** The bracketed tag, if any: «estado», «acción»… */
  tag: string | undefined;
  /** Page of the heading. */
  page: number;
  /** Body paragraphs, with the layout repaired. */
  paragraphs: string[];
}

interface Line {
  text: string;
  page: number;
}

const TAGGED = /^(\S.*?) \[([^\]]+)\]$/;

function looksLikeHeading(text: string, next: string | undefined): boolean {
  if (next === undefined || next.trim() === "") return false;
  if (text.length > 60 || !/^\p{Lu}/u.test(text)) return false;
  if (/[.:;,]$/.test(text)) return false;
  // A heading is followed by a sentence, not by another row of a list of names.
  return /[.:;]/.test(next) || next.length > 60;
}

/** True if the line ends a paragraph, so the next line does not continue it. */
function endsParagraph(text: string): boolean {
  return /[.!?:”»)]$/.test(text);
}

/** A line that continues the sentence above: lowercase, or a quote, parenthesis or number. */
const CONTINUES_VISUAL_LINE = /^(?:[\p{Ll}“¿¡(«]|\d+(?![\d:]))/u;

/**
 * Joins lines that the page break cut in the middle of a sentence. Plain-text lines are whole
 * paragraphs, so only a lowercase start continues the line above. With `visualLines` (the
 * `-table` mode) the lines are the lines of the page: a quote, a parenthesis or a number
 * continues the sentence too, and so does a lowercase start after «)» or «”».
 */
export function joinParagraphs(
  lines: readonly string[],
  visualLines = false,
): string[] {
  const paragraphs: string[] = [];
  let pending = "";
  const flush = () => {
    if (pending) paragraphs.push(pending);
    pending = "";
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const joins = visualLines
      ? CONTINUES_VISUAL_LINE.test(line) &&
        (!endsParagraph(pending) || /^\p{Ll}/u.test(line))
      : !endsParagraph(pending) && /^\p{Ll}/u.test(line);
    if (pending && joins) {
      pending += ` ${line}`;
    } else {
      flush();
      pending = line;
    }
  }
  flush();
  return paragraphs;
}

/**
 * Splits the pages of the PDF into glossary entries. `firstPage` and `lastPage` bound the
 * glossary (1-based, inclusive). Nothing is dropped silently: lines before the first heading
 * are reported in `orphans`.
 */
export function parseGlossary(
  pages: readonly string[],
  firstPage: number,
  lastPage: number,
): { entries: GlossaryEntry[]; orphans: string[] } {
  const lines: Line[] = [];
  for (let p = firstPage; p <= lastPage; p++) {
    for (const text of cleanPage(pages[p - 1] ?? "").split("\n")) {
      lines.push({ text, page: p });
    }
  }
  const entries: GlossaryEntry[] = [];
  const bodies: string[][] = [];
  const orphans: string[] = [];
  lines.forEach((line, i) => {
    if (line.text.trim() === "") {
      bodies.at(-1)?.push("");
      return;
    }
    const next = lines.slice(i + 1).find((l) => l.text.trim() !== "")?.text;
    const isNextAdjacent = lines[i + 1]?.text.trim() !== "";
    if (looksLikeHeading(line.text.trim(), isNextAdjacent ? next : undefined)) {
      const tagged = TAGGED.exec(line.text.trim());
      entries.push({
        heading: tagged?.[1] ?? line.text.trim(),
        tag: tagged?.[2],
        page: line.page,
        paragraphs: [],
      });
      bodies.push([]);
    } else if (bodies.length === 0) {
      orphans.push(line.text);
    } else {
      bodies.at(-1)?.push(line.text);
    }
  });
  entries.forEach((entry, i) => {
    entry.paragraphs = joinParagraphs(bodies[i] ?? []);
  });
  return { entries, orphans };
}
