// Audit of the numbers of the equipment and the classes (F2-10). It does not use the importers'
// parsers: for each number of an entry it looks for the entry's name and the number in the
// same line of the PDF text, or within the next three lines when the table wraps.
// Run from this package: `bun scripts/audit-numbers.ts`. Exits 1 if a number is not found.
import { readFileSync } from "node:fs";
import { cleanPage } from "./clean";
import { loadPages, loadTablePages } from "./source";

const load = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../content/es/${name}.json`, import.meta.url),
      "utf8",
    ),
  ) as Record<string, unknown>[];

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    // «1 500 po» and «1500 po» are the same number.
    .replace(/(\d) (?=\d{3}\b)/g, "$1")
    .replace(/\s+/g, " ");

const COIN_ES: Record<string, string> = {
  cp: "pc",
  sp: "pp",
  ep: "pe",
  gp: "po",
  pp: "ppt",
};

const pages = await loadPages();
const table = await loadTablePages(99, 103);
const lines: string[] = [];
for (let p = 99; p <= 112; p++) {
  lines.push(...cleanPage(pages[p - 1] ?? "").split("\n"));
}
for (const p of [99, 100, 101, 102, 103]) {
  lines.push(...(table[p] ?? "").replace(/\r/g, "").split("\n"));
}
const folded = lines.map(fold).filter((l) => l.trim() !== "");

const UNITS = /\d (kg|g|po|pp|pc|pe|ppt)\b/;

/**
 * True if the pattern is in the row of the entry. In the tables the row is one line with the
 * name in it, and then only that line counts; a name that wraps onto the next line («Armadura
 * de cuero» / «tachonado») is found by its first words. In the descriptions of the tools the
 * numbers are in the eight lines after the name.
 */
function near(name: string, pattern: RegExp, window = 9): boolean {
  const n = fold(name);
  const words = n.split(" ");
  const last = words.at(-1) ?? "";
  const start = words.slice(0, -1).join(" ");
  return folded.some((line, i) => {
    const whole = line.indexOf(n);
    const wrapped =
      whole < 0 && line.includes(start) && folded[i + 1]?.trim() === last
        ? line.indexOf(start) + start.length
        : -1;
    const at = whole >= 0 ? whole + n.length : wrapped;
    if (at < 0 || (whole >= 0 && whole > line.length)) return false;
    const rest = line.slice(at);
    // «Herramientas de albañil (10 po)» opens a description: its numbers come on the next lines.
    if (!rest.trimStart().startsWith("(") && UNITS.test(rest)) {
      return pattern.test(rest);
    }
    return pattern.test(
      folded
        .slice(i, i + window)
        .join(" ")
        .slice(at),
    );
  });
}

const decimal = (n: number) => String(n).replace(".", ",");
let failures = 0;
const fail = (msg: string) => {
  failures++;
  console.log(msg);
};

for (const e of load("equipment")) {
  const name = (e.name as { es: string }).es;
  const cost = e.cost as { amount: number; coin: string } | undefined;
  const weight = e.weightKg as number | undefined;
  if (cost) {
    const amount = String(cost.amount);
    const coin = COIN_ES[cost.coin];
    if (!near(name, new RegExp(`(^|[^\\d,])${amount} ${coin}\\b`))) {
      fail(`${e.id}: cost ${amount} ${coin} not next to «${name}»`);
    }
  }
  if (weight !== undefined && weight > 0) {
    const kg = `(^|[^\\d,])${decimal(weight)} kg`;
    const g = `(^|[^\\d,])${Math.round(weight * 1000)} g\\b`;
    // A tool is described as «Nombre (coste)» and, two lines below, «Peso: 4 kg».
    const found =
      e.kind === "tool"
        ? near(name, new RegExp(`peso: ${decimal(weight)} kg\\b`), 4)
        : near(name, new RegExp(`${kg}|${g}`));
    if (!found) {
      fail(`${e.id}: weight ${decimal(weight)} kg not next to «${name}»`);
    }
  }
  const damage = e.damage as { dice: string } | undefined;
  if (damage && !near(name, new RegExp(damage.dice))) {
    fail(`${e.id}: damage ${damage.dice} not next to «${name}»`);
  }
}

// Classes: the hit die, and the number of skills to choose, in the text of the class page.
const SKILLS = /Elige (\d+|dos|tres|cuatro)/;
const WORDS: Record<string, number> = { dos: 2, tres: 3, cuatro: 4 };
for (const c of load("classes")) {
  const page = c.page as number;
  const text = pages
    .slice(page - 1, page + 1)
    .map(cleanPage)
    .join("\n");
  const die = `1d${c.hitDie as number}`;
  if (!new RegExp(`\\b${die}\\b`).test(text)) {
    fail(`${c.id}: hit die ${die} not on the class page`);
  }
  const skill = (c.skillChoices as { count: number }).count;
  const found = SKILLS.exec(text);
  const count = found ? (WORDS[found[1] ?? ""] ?? Number(found[1])) : undefined;
  if (count !== skill) {
    fail(`${c.id}: skills to choose ${skill}, the page says ${count ?? "?"}`);
  }
}

console.log(
  failures === 0 ? "all numbers found" : `${failures} number(s) not found`,
);
process.exit(failures > 0 ? 1 : 0);
