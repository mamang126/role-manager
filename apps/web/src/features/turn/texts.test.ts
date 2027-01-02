import { describe, expect, test } from "bun:test";
import {
  characterSchema,
  stateSchema,
  turnHelp,
} from "@role-manager/system-dnd5e";
import { loadCatalog } from "@role-manager/system-dnd5e/content";
import { turnEs } from "../../i18n/turn.es";

const rules = loadCatalog();
const CONDITIONS = [
  "frightened",
  "poisoned",
  "invisible",
  "charmed",
  "prone",
  "grappled",
];

describe("texts of the turn help", () => {
  test("every key the rules give has its text", () => {
    const missing = new Set<string>();
    const need = (table: object, key: string) => {
      if (!Object.hasOwn(table, key)) missing.add(key);
    };
    for (const classId of Object.keys(rules.creation.classes)) {
      for (const speciesId of Object.keys(rules.creation.species)) {
        const lineages = rules.creation.species[speciesId]!.lineages;
        for (const lineage of [undefined, ...lineages.map((l) => l.id)]) {
          const data = characterSchema.parse({
            choices: { classId, speciesId, species: { lineage } },
          });
          // Healthy, limited by everything at once, and about to die.
          for (const state of [
            {},
            { conditions: CONDITIONS, exhaustion: 1 },
            { damage: 999 },
          ]) {
            data.state = stateSchema.parse(state);
            const help = turnHelp(data, rules);
            need(turnEs.status, help.status === "ok" ? "down" : help.status);
            help.warnings.forEach((w) => need(turnEs.warnings, w.key));
            for (const option of [
              ...help.start,
              ...help.action,
              ...help.bonus,
              ...help.movement,
              ...help.reaction,
              ...help.onHit,
            ]) {
              if (option.key) need(turnEs.basic, option.key);
              if (option.unavailable) {
                need(turnEs.reasons, option.unavailable);
              }
              for (const note of option.notes) {
                if (!note.startsWith("mastery-")) need(turnEs.notes, note);
              }
              for (const roll of option.rolls) {
                if (roll.purpose !== "check") {
                  need(turnEs.buttons, roll.purpose);
                }
              }
            }
          }
        }
      }
    }
    expect([...missing]).toEqual([]);
  });
});
