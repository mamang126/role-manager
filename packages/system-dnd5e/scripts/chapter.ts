import { cleanPage } from "./clean";
import { joinParagraphs } from "./glossary";

export interface Line {
  text: string;
  page: number;
}

/** Cleaned lines of the pages `first` to `last` (1-based, inclusive). Blank lines are kept. */
export function chapterLines(
  pages: readonly string[],
  first: number,
  last: number,
): Line[] {
  const lines: Line[] = [];
  for (let p = first; p <= last; p++) {
    for (const text of cleanPage(pages[p - 1] ?? "").split("\n")) {
      lines.push({ text, page: p });
    }
  }
  return lines;
}

/** Index of the first line at or after `from` whose trimmed text equals `text`. */
export function findLine(
  lines: readonly Line[],
  text: string,
  from = 0,
): number {
  const i = lines.findIndex((l, n) => n >= from && l.text.trim() === text);
  if (i < 0) throw new Error(`Line «${text}» not found in the source`);
  return i;
}

/**
 * Name of a named block («Linaje dracónico.», «Visión en la oscuridad.»): a short capitalised
 * phrase without commas or colons, then a full stop and a sentence. A parenthesis is allowed
 * («Abrasión del fuego (gigante de fuego).»).
 */
const NAMED = String.raw`\p{Lu}[^.:,;“”()]{1,40}(?: \([^)]{1,30}\))?`;
const NAMED_AT_START = new RegExp(String.raw`^(${NAMED})\. (?=\p{Lu})`, "u");
const NAMED_ANYWHERE = new RegExp(
  String.raw`(?<=^|[.!?”] )(${NAMED})\. (?=\p{Lu})`,
  "gu",
);
const INTRO = new RegExp(
  String.raw`^(.*?(?:beneficios|especiales|siguientes):) (?=\p{Lu})`,
  "u",
);

/** Decides if a candidate is a real name. By default: up to four words. */
export type NameFilter = (name: string) => boolean;
export const shortName: NameFilter = (name) =>
  name.replace(/ \(.*\)$/, "").split(" ").length <= 4;

/**
 * Splits paragraphs so that every named block starts its own paragraph, also when the PDF
 * layout glued it to the previous sentence or to the introduction («…beneficios: Mejora…»).
 */
export function splitNamedBlocks(
  paragraphs: readonly string[],
  accept: NameFilter = shortName,
): string[] {
  const result: string[] = [];
  for (const paragraph of paragraphs) {
    const intro = INTRO.exec(paragraph);
    let rest = paragraph;
    if (intro) {
      const afterIntro = paragraph.slice(intro[0].length);
      const name = NAMED_AT_START.exec(afterIntro)?.[1];
      if (name && accept(name)) {
        result.push(intro[1] ?? "");
        rest = afterIntro;
      }
    }
    const marked = rest.replace(
      NAMED_ANYWHERE,
      (all: string, name: string, offset: number) =>
        accept(name) && offset > 0 ? `\n${all}` : all,
    );
    result.push(...marked.split("\n").map((part) => part.trim()));
  }
  return result;
}

/** The name at the start of a named block, if the paragraph is one. */
export function blockName(
  paragraph: string,
  accept: NameFilter = shortName,
): string | undefined {
  const name = NAMED_AT_START.exec(paragraph)?.[1];
  return name && accept(name) ? name : undefined;
}

export { joinParagraphs };
