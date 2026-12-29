import { cleanPage } from "./clean";
import { fold } from "./terms";

/**
 * Reads the pages of the rules chapters in `pdftotext -table` mode. The pages have two text
 * columns and tables inside them. In this mode a table keeps its rows on one line, so the
 * columns of a page are cut at the gutter, left half first and then the right half, and the
 * runs of lines that have gaps inside are read as tables.
 */

export type Item =
  | { kind: "line"; text: string; page: number }
  | { kind: "table"; caption?: string; rows: string[][]; page: number };

const FOOTER = /^(\d+\s+)?Documento de referencia del sistema 5\.2\.1$/;

interface Fragment {
  x: number;
  text: string;
}

/** Pieces of a line separated by two or more spaces, with the column where each starts. */
function fragments(line: string): Fragment[] {
  return [...line.matchAll(/\S+(?: \S+)*/g)].map((m) => ({
    x: m.index,
    text: m[0],
  }));
}

/** Column where the right half of the page starts, or undefined if it has one column. */
function gutterStart(lines: readonly string[]): number | undefined {
  const counts = new Map<number, number>();
  for (const line of lines) {
    for (const f of fragments(line)) {
      if (f.x >= 40 && f.x <= 80) counts.set(f.x, (counts.get(f.x) ?? 0) + 1);
    }
  }
  const max = Math.max(0, ...counts.values());
  // The right column starts at the first column where many lines start a piece of text; a
  // table inside the right column has more starts further right, so the leftmost one wins.
  const starts = [...counts.entries()]
    .filter(([, n]) => n >= 6 && n * 2 >= max)
    .map(([x]) => x);
  return starts.length > 0 ? Math.min(...starts) : undefined;
}

/**
 * Tables that span both columns although no piece of text crosses the gutter: their last
 * column starts where the right column does, so the reader cannot tell it from prose. The
 * names are the ones the text uses («la tabla “Equipo inicial a niveles superiores”»).
 */
const WIDE_TABLES = new Set(["equipo inicial a niveles superiores"]);

/**
 * Lines of a page in reading order, as runs: the left column, then the right one, with the
 * lines that cross the gutter (a table as wide as the page) as a run of their own between them.
 */
export function pageRuns(
  page: string,
  problems: string[],
  pageNumber: number,
): string[][] {
  const lines = page
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() !== "" && !FOOTER.test(l.trim()));
  const start = gutterStart(lines);
  if (start === undefined) return [lines];
  const right = (l: string) => l.slice(start).trim() !== "";
  // A piece of text that begins before the gutter and ends after it.
  const crosses = (l: string) =>
    fragments(l).some((f) => f.x < start && f.x + f.text.length > start);
  // A wide table: lines that cross the gutter, the header lines above them (nothing on the
  // right of those) and the lines between.
  const wide = lines.map(crosses);
  // The wide tables named above belong to the text of the left column, not to the right one.
  const named = new Set<number>();
  lines.forEach((line, i) => {
    const left = fragments(line.slice(0, start));
    if (!WIDE_TABLES.has(fold(left.map((f) => f.text).join(" ")))) return;
    // The title, the header, the rows and the lines that wrap a cell.
    let j = i;
    while (j < lines.length) {
      const next = fragments((lines[j] ?? "").slice(0, start));
      const isTable =
        j === i ||
        next.length >= 2 ||
        (next.length === 1 && (next[0]?.x ?? 0) >= 15);
      if (!isTable) break;
      wide[j] = true;
      named.add(j);
      j++;
    }
  });
  const first = wide.indexOf(true);
  const last = wide.lastIndexOf(true);
  if (first >= 0) {
    let from = first;
    while (from > 0 && !right(lines[from - 1] ?? "")) from--;
    let to = last;
    while (to < lines.length - 1 && !right(lines[to + 1] ?? "")) to++;
    for (let i = from; i <= to; i++) wide[i] = true;
  }
  const runs: string[][] = [];
  let column: { left: string[]; right: string[] } = { left: [], right: [] };
  const flushColumns = () => {
    if (column.left.length > 0) runs.push(column.left);
    if (column.right.length > 0) runs.push(column.right);
    column = { left: [], right: [] };
  };
  let band: string[] = [];
  lines.forEach((line, i) => {
    if (wide[i]) {
      if (band.length === 0) {
        if (named.has(i)) {
          // Only the left column goes before the table; the right one comes after it.
          if (column.left.length > 0) runs.push(column.left);
          column.left = [];
        } else {
          flushColumns();
        }
      }
      band.push(line);
      return;
    }
    if (band.length > 0) {
      runs.push(band);
      band = [];
    }
    if (line.slice(0, start).trim())
      column.left.push(line.slice(0, start).trimEnd());
    if (right(line)) column.right.push(line.slice(start).trimEnd());
  });
  if (band.length > 0) runs.push(band);
  flushColumns();
  void problems;
  void pageNumber;
  return runs;
}

const TOLERANCE = 3;

function columnOf(anchors: readonly number[], x: number): number {
  let col = 0;
  anchors.forEach((a, i) => {
    if (a <= x + TOLERANCE) col = i;
  });
  return col;
}

function joinCell(parts: readonly string[]): string {
  // Joined with line breaks so that a word split at the end of a line is mended.
  return cleanPage(parts.join("\n")).replace(/\s+/g, " ").trim();
}

/** Turns the lines of a table into rows, with a cell per column of the header line. */
function buildRows(block: readonly string[]): string[][] {
  const anchors = fragments(block[0] ?? "").map((f) => f.x);
  const rows: string[][][] = [];
  for (const line of block) {
    const frs = fragments(line);
    const cols = frs.map((f) => columnOf(anchors, f.x));
    const first = frs.find((_, i) => cols[i] === 0);
    // A piece that starts in lowercase or with a parenthesis continues the cell above.
    const startsRow =
      rows.length === 0 ||
      (first !== undefined && !/^[\p{Ll}(]/u.test(first.text));
    if (startsRow) rows.push(anchors.map(() => []));
    const row = rows.at(-1);
    frs.forEach((f, i) => row?.[cols[i] ?? 0]?.push(f.text));
  }
  return rows.map((r) => r.map(joinCell));
}

/**
 * Splits the lines of a half-page into text lines and tables. A table is a run of two or more
 * lines that have gaps inside, plus the lines under them that continue a wrapped cell. The
 * title of a table is the line above it that names it, as the text does: «la tabla “X”».
 */
function halfItems(
  lines: readonly string[],
  page: number,
  names: ReadonlySet<string>,
): Item[] {
  const items: Item[] = [];
  const joined = (line: string) =>
    fragments(line)
      .map((f) => f.text)
      .join(" ");
  // A list item («•  Text», «3:  Text») has a gap after its mark, but it is not a table row.
  const isRow = (line: string) => {
    const frs = fragments(line);
    return frs.length >= 2 && !/^(•|\d+:)$/.test(frs[0]?.text ?? "");
  };
  let i = 0;
  while (i < lines.length) {
    let caption: string | undefined;
    let line = lines[i] ?? "";
    // The title of a table printed with wide spaces looks like a row of cells.
    if (
      isRow(line) &&
      names.has(fold(joined(line))) &&
      isRow(lines[i + 1] ?? "")
    ) {
      caption = joined(line);
      i++;
      line = lines[i] ?? "";
    }
    if (isRow(line) && isRow(lines[i + 1] ?? "")) {
      const anchors = fragments(line).map((f) => f.x);
      const block = [line];
      i++;
      while (i < lines.length) {
        const next = lines[i] ?? "";
        const frs = fragments(next);
        const continues =
          isRow(next) ||
          (frs.length === 1 &&
            ((frs[0]?.x ?? 0) >= (anchors[1] ?? 99) - 2 ||
              // The end of a word that wrapped in the first column: «Escon-» / «derse».
              /^[\p{Ll}(]/u.test(frs[0]?.text ?? "")));
        if (!continues) break;
        block.push(next);
        i++;
      }
      if (caption === undefined) {
        const last = items.at(-1);
        const before = items.at(-2);
        if (
          last?.kind === "line" &&
          before?.kind === "line" &&
          names.has(fold(`${before.text} ${last.text}`))
        ) {
          caption = `${before.text} ${last.text}`;
          items.splice(-2, 2);
        } else if (
          last?.kind === "line" &&
          last.text.length <= 60 &&
          !/[.:;,]$/.test(last.text)
        ) {
          caption = last.text;
          items.pop();
        }
      }
      items.push({ kind: "table", caption, rows: buildRows(block), page });
    } else {
      if (caption !== undefined) {
        items.push({ kind: "line", text: caption, page });
      }
      items.push({ kind: "line", text: joined(line), page });
      i++;
    }
  }
  return items;
}

/** Names of the tables that the text mentions: «la tabla “Habilidades”», folded. */
function tableNames(runs: readonly (readonly string[])[]): Set<string> {
  const names = new Set<string>();
  for (const run of runs) {
    const text = cleanPage(run.join("\n")).replace(/\s+/g, " ");
    for (const m of text.matchAll(/tablas? “([^”]+)”/g)) {
      names.add(fold(m[1] ?? ""));
    }
  }
  return names;
}

/** Items of the pages `first` to `last`, in reading order. */
export function chapterItems(
  tablePages: Readonly<Record<number, string>>,
  first: number,
  last: number,
  problems: string[],
): Item[] {
  const pages = [];
  for (let p = first; p <= last; p++) {
    pages.push({ page: p, runs: pageRuns(tablePages[p] ?? "", problems, p) });
  }
  const names = tableNames(pages.flatMap((p) => p.runs));
  return pages.flatMap(({ page, runs }) =>
    runs.flatMap((run) => halfItems(run, page, names)),
  );
}
