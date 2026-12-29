// Regenerates `content/es/*.json` from the official PDF. Run: `bun run import`.
// Two runs give the same files. Anything the importer does not recognise is printed and
// makes the run fail, so nothing is dropped silently.
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { importConditions } from "./conditions";
import { parseGlossary } from "./glossary";
import { importOrigins } from "./origins";
import { loadPages } from "./source";

/** «Glosario de reglas» runs from page 194 to the page before «Monstruos» (278). */
const GLOSSARY = { first: 194, last: 277 } as const;

const outDir = fileURLToPath(new URL("../content/es/", import.meta.url));

function write(name: string, data: unknown): void {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(`${outDir}${name}.json`, `${JSON.stringify(data, null, 2)}\n`);
}

const pages = await loadPages();
const glossary = parseGlossary(pages, GLOSSARY.first, GLOSSARY.last);
const problems: string[] = [];

const conditions = importConditions(glossary.entries);
problems.push(...conditions.problems);
write("conditions", conditions.conditions);
console.log(`conditions: ${conditions.conditions.length}`);

const origins = importOrigins(pages);
problems.push(...origins.problems);
write("backgrounds", origins.backgrounds);
write("species", origins.species);
write("feats", origins.feats);
console.log(
  `backgrounds: ${origins.backgrounds.length}, species: ${origins.species.length}, feats: ${origins.feats.length}`,
);

if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s):\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
