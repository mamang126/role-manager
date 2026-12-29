// Regenerates `content/es/*.json` from the official PDF. Run: `bun run import`.
// Two runs give the same files. Anything the importer does not recognise is printed and
// makes the run fail, so nothing is dropped silently.
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { importConditions } from "./conditions";
import { importClasses } from "./classes";
import { importEquipment } from "./equipment";
import { parseGlossary } from "./glossary";
import { importOrigins } from "./origins";
import { withConditionRefs } from "./refs";
import { loadPages, loadTablePages } from "./source";
import { importSpells } from "./spells";
import { importTerms } from "./terms";

/** «Glosario de reglas» runs from page 194 to 210; «Herramientas del juego» starts on 211. */
const GLOSSARY = { first: 194, last: 210 } as const;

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
write(
  "species",
  origins.species.map((s) =>
    withConditionRefs(
      s,
      s.traits.map((t) => t.text.es),
    ),
  ),
);
write(
  "feats",
  origins.feats.map((f) => withConditionRefs(f, [f.text.es])),
);
console.log(
  `backgrounds: ${origins.backgrounds.length}, species: ${origins.species.length}, feats: ${origins.feats.length}`,
);

const classes = importClasses(pages);
problems.push(...classes.problems);
write(
  "classes",
  classes.classes.map((c) =>
    withConditionRefs(
      c,
      c.features.map((f) => f.text.es),
    ),
  ),
);
console.log(`classes: ${classes.classes.length}`);

const equipment = importEquipment(pages, await loadTablePages(99, 103));
problems.push(...equipment.problems);
write("equipment", equipment.equipment);
console.log(`equipment: ${equipment.equipment.length}`);

const spells = importSpells(pages);
problems.push(...spells.problems);
write(
  "spells",
  spells.spells.map((s) =>
    withConditionRefs(s, [s.text.es, s.higherLevels?.es ?? ""]),
  ),
);
console.log(
  `spells: ${spells.spells.length} (the section describes ${spells.totalInSource} in all)`,
);

const terms = importTerms(glossary.entries);
problems.push(...terms.problems);
write(
  "terms",
  terms.terms.map((t) => withConditionRefs(t, [t.text.es])),
);
console.log(
  `terms: ${terms.terms.length} (${terms.unmatched.length} quoted names match no entry)`,
);

if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s):\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
