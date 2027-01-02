// Regenerates `content/es/*.json` from the official PDF. Run: `bun run import`.
// Two runs give the same files. Anything the importer does not recognise is printed and
// makes the run fail, so nothing is dropped silently.
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { importConditions } from "./conditions";
import { importClasses } from "./classes";
import { importEquipment } from "./equipment";
import { parseGlossary } from "./glossary";
import { BESTIARY, BESTIARY_INDEX, importMonsters } from "./monsters";
import { importOrigins } from "./origins";
import { withConditionRefs } from "./refs";
import { loadPages, loadRawPages, loadTablePages } from "./source";
import { importSpells } from "./spells";
import { addLinks, buildNameIndex } from "./links";
import { importRules } from "./rules";
import { importTerms } from "./terms";
import { creationDataSchema } from "../src/creation-data";
import { buildVocabulary } from "./vocabulary";
import { importCreation, importExtraRules } from "./creation";

/** «Glosario de reglas» runs from page 194 to 210; «Herramientas del juego» starts on 211. */
const GLOSSARY = { first: 194, last: 210 } as const;

const outDir = fileURLToPath(new URL("../content/es/", import.meta.url));

function write(name: string, data: unknown): void {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(`${outDir}${name}.json`, `${JSON.stringify(data, null, 2)}\n`);
}

write("vocabulary", buildVocabulary());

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
const rules = importRules(
  pages,
  await loadTablePages(5, 31).then(async (a) => ({
    ...a,
    ...(await loadTablePages(114, 117)),
  })),
);
problems.push(...rules.problems);
const linked = addLinks(
  [...terms.terms, ...rules.rules],
  buildNameIndex(terms.terms, rules.rules),
);
write(
  "terms",
  linked.entries
    .filter((e) => e.type === "term")
    .map((t) => withConditionRefs(t, [t.text.es])),
);
const extra = importExtraRules(pages);
problems.push(...extra.problems);
const allRules = [
  ...linked.entries.filter((e) => e.type === "rule"),
  ...extra.rules,
].map((r) => withConditionRefs(r, [r.text.es]));
write("rules", allRules);

const creation = importCreation({
  pages,
  classTables: await loadTablePages(32, 88),
  classes: classes.classes,
  backgrounds: origins.backgrounds,
  species: origins.species,
  feats: origins.feats,
  spells: spells.spells,
  equipment: equipment.equipment,
  rules: allRules,
});
problems.push(...creation.problems);
write("creation", creationDataSchema.parse(creation.data));
console.log(
  `terms: ${terms.terms.length}, rules: ${rules.rules.length} (${linked.unmatched.length} quoted names match no entry)`,
);

const bestiary = importMonsters(
  await loadRawPages(BESTIARY.first, BESTIARY.last),
  await loadRawPages(BESTIARY_INDEX.first, BESTIARY_INDEX.last),
);
problems.push(...bestiary.problems);
write("monsters", bestiary.monsters);
console.log(`monsters: ${bestiary.monsters.length}`);

if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s):\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
