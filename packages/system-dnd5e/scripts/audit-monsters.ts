// The numbers of every stat block against the PDF in table mode, which lays the pages out in
// another way than the raw mode the importer reads (F5-2). Text is checked by `audit.ts`.
// Run from this package: `bun scripts/audit-monsters.ts`. Exits 1 on any difference.
import { readFileSync } from "node:fs";
import { monsterSchema } from "../src/monsters";
import { BESTIARY } from "./monsters";
import { loadTablePages } from "./source";

const monsters = monsterSchema
  .array()
  .parse(
    JSON.parse(
      readFileSync(
        new URL("../content/es/monsters.json", import.meta.url),
        "utf8",
      ),
    ),
  );
const pages = await loadTablePages(BESTIARY.first, BESTIARY.last);

const SHORT = {
  str: "Fue",
  dex: "Des",
  con: "Con",
  int: "Int",
  wis: "Sab",
  cha: "Car",
} as const;

/** The text as a pattern that ignores how much space the layout leaves. */
const pattern = (text: string) =>
  new RegExp(
    text
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/-/g, "[-−]")
      .split(" ")
      .join("\\s+"),
  );
const signed = (n: number) => (n < 0 ? `-${-n}` : `+${n}`);

let missing = 0;
for (const m of monsters) {
  // A stat block can run onto the next page.
  const window = `${pages[m.page] ?? ""}\n${pages[m.page + 1] ?? ""}`;
  const expected = [
    `CA: ${m.armorClass}`,
    `Iniciativa: ${signed(m.initiative.bonus)} (${m.initiative.score})`,
    `PG: ${m.hitPoints.average} (${m.hitPoints.formula.replaceAll("+", "+")})`,
    `VD: ${m.challenge}`,
    ...Object.entries(m.abilities).map(
      ([key, a]) =>
        `${SHORT[key as keyof typeof SHORT]} ${a.score} ${signed(a.modifier)}`,
    ),
  ];
  for (const text of expected) {
    if (!pattern(text).test(window)) {
      missing++;
      console.log(`${m.id} (p. ${m.page}): «${text}» not found`);
    }
  }
}
console.log(`${monsters.length} stat blocks, ${missing} numbers not found`);
process.exit(missing > 0 ? 1 : 0);
