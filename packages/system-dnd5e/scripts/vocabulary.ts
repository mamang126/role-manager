import { ABILITIES } from "./classes";
import { DAMAGE_TYPES, MASTERY_IDS } from "./equipment";
import { SKILL_IDS } from "./origins";
import { SCHOOLS } from "./spells";

/**
 * Spanish display names of the IDs that entries store (`str`, `evocation`, `animal-handling`…).
 * They come from the same tables the importers use to read the PDF, inverted, so a name on screen
 * is the word the PDF uses and no translation is written by hand.
 */
function invert(map: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, id] of Object.entries(map)) {
    out[id] = name.charAt(0).toUpperCase() + name.slice(1);
  }
  return Object.fromEntries(
    Object.entries(out).sort(([a], [b]) => a.localeCompare(b)),
  );
}

export function buildVocabulary() {
  return {
    abilities: invert(ABILITIES),
    skills: invert(SKILL_IDS),
    schools: invert(SCHOOLS),
    damageTypes: invert(DAMAGE_TYPES),
    mastery: invert(MASTERY_IDS),
  };
}
