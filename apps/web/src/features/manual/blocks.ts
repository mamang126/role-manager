/**
 * Splits the plain text of an entry into blocks the interface can lay out. The content has no
 * markup (D-52, D-53): paragraphs are separated by a blank line, a table is a caption followed
 * by one row per line with « | » between cells, and a heading is a short line with no final
 * punctuation. The heading rule is a heuristic and is only used to make long texts easier to read.
 */
export type Block =
  | { kind: "paragraph"; text: string }
  | { kind: "heading"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "table"; caption?: string; header: string[]; rows: string[][] };

const CELL_SEPARATOR = " | ";
const MAX_HEADING = 60;
// A line that ends like a sentence is not a heading: «.», «?», «!», «:», «;», «,», «)», «»», «”».
const SENTENCE_END = /[.?!:;,)»”]$/;

// A line that ends in one of these was cut by the layout in the middle of a sentence.
const CONNECTORS = new Set([
  "de",
  "del",
  "la",
  "el",
  "los",
  "las",
  "y",
  "o",
  "a",
  "al",
  "en",
  "con",
  "que",
  "un",
  "una",
  "por",
  "para",
  "se",
  "su",
  "tu",
  "tus",
  "es",
  "e",
  "u",
  "si",
  "como",
]);

function isTable(lines: string[]): boolean {
  return lines.length >= 2 && lines.every((l) => l.includes(CELL_SEPARATOR));
}

function isHeading(paragraph: string): boolean {
  return (
    paragraph.length <= MAX_HEADING &&
    !paragraph.includes("\n") &&
    !paragraph.startsWith("•") &&
    !SENTENCE_END.test(paragraph) &&
    !CONNECTORS.has(paragraph.split(" ").at(-1)?.toLowerCase() ?? "")
  );
}

export function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  const paragraphs = text.split("\n\n").filter((p) => p.trim() !== "");
  for (const [index, paragraph] of paragraphs.entries()) {
    const lines = paragraph.split("\n");
    if (isTable(lines)) {
      const [first = "", ...rest] = lines;
      const previous = blocks.at(-1);
      let caption: string | undefined;
      if (previous?.kind === "heading" || previous?.kind === "paragraph") {
        // The line before a table is its title, unless it is a sentence.
        if (previous.text.length <= 80 && !SENTENCE_END.test(previous.text)) {
          caption = previous.text;
          blocks.pop();
        }
      }
      const header = first.split(CELL_SEPARATOR);
      blocks.push({
        kind: "table",
        caption,
        header,
        rows: rest.map((row) => row.split(CELL_SEPARATOR)),
      });
    } else if (paragraph.startsWith("• ")) {
      const item = paragraph.slice(2);
      const previous = blocks.at(-1);
      if (previous?.kind === "list") previous.items.push(item);
      else blocks.push({ kind: "list", items: [item] });
    } else if (isHeading(paragraph) && index < paragraphs.length - 1) {
      blocks.push({ kind: "heading", text: paragraph });
    } else {
      blocks.push({ kind: "paragraph", text: paragraph });
    }
  }
  return blocks;
}
