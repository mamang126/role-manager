import type { Choices } from "./character";

export {
  afterDamage,
  afterHeal,
  currentHitPoints,
  type HitPoints,
  type HitPointsAfter,
} from "./health";

/*
 * Changing an earlier choice can leave later ones meaningless. These functions say which
 * are lost, so the interface can warn before doing it. Pure: the browser uses them too.
 */

export type Root = "classId" | "backgroundId" | "speciesId";

const CLASS_FIELDS = [
  "classSkills",
  "classTools",
  "order",
  "fightingStyle",
  "weaponMastery",
  "expertise",
  "invocation",
  "tome",
  "cantrips",
  "spells",
  "spellbook",
  "classEquipment",
  "extraLanguage",
] as const;
const BACKGROUND_FIELDS = [
  "backgroundFeat",
  "backgroundTool",
  "backgroundEquipment",
] as const;

const filled = (value: unknown): boolean => {
  if (value === undefined || value === null || value === "") return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.values(value).some(filled);
  return true;
};

/**
 * Sets the class, background or species and drops what depended on the previous one.
 * `lost` names the dropped choices; it is empty when nothing had been chosen yet.
 */
export function changeRoot(
  choices: Choices,
  root: Root,
  id: string,
): { choices: Choices; lost: string[] } {
  if (choices[root] === id) return { choices, lost: [] };
  const next: Choices = structuredClone(choices);
  const fields = next as unknown as Record<string, unknown>;
  const lost: string[] = [];
  const drop = (field: keyof Choices) => {
    if (!filled(fields[field])) return;
    lost.push(field);
    if (Array.isArray(fields[field])) fields[field] = [];
    else delete fields[field];
  };
  next[root] = id;
  if (root === "classId") CLASS_FIELDS.forEach(drop);
  if (root === "backgroundId") {
    BACKGROUND_FIELDS.forEach(drop);
    if (filled(next.abilities.bonus)) lost.push("abilities.bonus");
    next.abilities.bonus = {};
  }
  if (root === "speciesId") {
    if (filled(next.species)) lost.push("species");
    next.species = {};
  }
  return { choices: next, lost };
}

/**
 * Sets one choice by its path (`species.lineage`, `tome.cantrips`) and drops what only made
 * sense with the previous value.
 */
export function setChoice(
  choices: Choices,
  path: string,
  value: string | string[],
): Choices {
  const next = structuredClone(choices) as unknown as Record<string, unknown>;
  const keys = path.split(".");
  const last = keys.pop() ?? "";
  let node = next;
  for (const key of keys) {
    node[key] ??=
      key === "tome"
        ? { cantrips: [], rituals: [] }
        : { cantrips: [], proficiencies: [] };
    node = node[key] as Record<string, unknown>;
  }
  if (node[last] === value) return choices;
  node[last] = value;
  const result = next as unknown as Choices;
  // A feat's spells belong to its list.
  if (last === "list") {
    node.cantrips = [];
    delete node.spell;
  }
  if (path === "species.originFeat") delete result.species.originFeatChoice;
  if (path === "invocation") delete result.tome;
  // Only spells written in the book can be prepared.
  if (path === "spellbook") {
    result.spells = result.spells.filter((id) => result.spellbook.includes(id));
  }
  return result;
}
