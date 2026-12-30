import { emptyCharacter, stateSchema, type CharacterData } from "./character";
import type { RulesData } from "./engine/context";
import { startingInventory } from "./engine/inventory";
import { applyRecommendations } from "./engine/recommend";

/*
 * One ready-made character per class (PE-7): the choices are those of the quick path of the
 * assistant, so they follow its recommendations. Names are invented by the project.
 */

export interface Pregenerated {
  classId: string;
  speciesId: string;
  name: string;
  portrait: CharacterData["portrait"];
}

export const PREGENERATED: readonly Pregenerated[] = [
  { classId: "barbarian", speciesId: "orc", name: "Kora", portrait: "flame" },
  { classId: "bard", speciesId: "halfling", name: "Lilo", portrait: "lute" },
  { classId: "cleric", speciesId: "dwarf", name: "Brunna", portrait: "sun" },
  { classId: "druid", speciesId: "gnome", name: "Musgo", portrait: "leaf" },
  { classId: "fighter", speciesId: "human", name: "Aldo", portrait: "sword" },
  { classId: "monk", speciesId: "human", name: "Sen", portrait: "star" },
  {
    classId: "paladin",
    speciesId: "dragonborn",
    name: "Varek",
    portrait: "shield",
  },
  { classId: "ranger", speciesId: "elf", name: "Iria", portrait: "bow" },
  { classId: "rogue", speciesId: "halfling", name: "Nix", portrait: "moon" },
  {
    classId: "sorcerer",
    speciesId: "tiefling",
    name: "Zaida",
    portrait: "flame",
  },
  {
    classId: "warlock",
    speciesId: "tiefling",
    name: "Morran",
    portrait: "skull",
  },
  { classId: "wizard", speciesId: "elf", name: "Elandra", portrait: "staff" },
];

/** A finished copy of the ready-made character of that class, with its starting equipment. */
export function buildPregenerated(
  classId: string,
  rules: RulesData,
): CharacterData | undefined {
  const preset = PREGENERATED.find((p) => p.classId === classId);
  if (!preset) return undefined;
  const draft = emptyCharacter();
  draft.name = preset.name;
  draft.portrait = preset.portrait;
  draft.choices.classId = preset.classId;
  draft.choices.speciesId = preset.speciesId;
  const data = applyRecommendations(draft, rules);
  data.state = stateSchema.parse(startingInventory(data, rules));
  return data;
}
