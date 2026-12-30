import type { CharacterData, FeatChoice } from "../character";
import type { CreationData } from "../creation-data";
import type {
  Ability,
  Background,
  ClassEntry,
  Entry,
  Equipment,
  Feat,
  Species,
  Spell,
} from "../schemas";

/*
 * What the engine reads: the entries of the manual and the creation data. The server passes
 * its catalog; the engine never touches files, so it can be tested with anything.
 */
export interface RulesData {
  entries: readonly Entry[];
  creation: CreationData;
  get(type: string, id: string): Entry | undefined;
}

export const ABILITY_IDS: readonly Ability[] = [
  "str",
  "dex",
  "con",
  "int",
  "wis",
  "cha",
];

type ByType = {
  class: ClassEntry;
  species: Species;
  background: Background;
  feat: Feat;
  spell: Spell;
  equipment: Equipment;
};

export function entry<T extends keyof ByType>(
  rules: RulesData,
  type: T,
  id: string | undefined,
): ByType[T] | undefined {
  return id ? (rules.get(type, id) as ByType[T] | undefined) : undefined;
}

/** A feat the character has, with where it comes from and what was chosen for it. */
export interface OwnedFeat {
  id: string;
  from: "background" | "species" | "class";
  choice: FeatChoice | undefined;
}

export function ownedFeats(data: CharacterData, rules: RulesData): OwnedFeat[] {
  const { choices } = data;
  const feats: OwnedFeat[] = [];
  const background = entry(rules, "background", choices.backgroundId);
  if (background) {
    feats.push({
      id: background.feat.slice("feat/".length),
      from: "background",
      choice: choices.backgroundFeat,
    });
  }
  // species/human «Versátil».
  if (choices.speciesId === "human" && choices.species.originFeat) {
    feats.push({
      id: choices.species.originFeat,
      from: "species",
      choice: choices.species.originFeatChoice,
    });
  }
  // class/fighter «Estilo de combate».
  if (choices.classId === "fighter" && choices.fightingStyle) {
    feats.push({ id: choices.fightingStyle, from: "class", choice: undefined });
  }
  return feats;
}

export const hasFeat = (feats: readonly OwnedFeat[], id: string) =>
  feats.some((f) => f.id === id);

/** The spell list a background fixes for Magic Initiate («(clérigo)», «(mago)»). */
export function fixedSpellList(
  background: Background,
): "cleric" | "druid" | "wizard" | undefined {
  const note = background.featNote?.es ?? "";
  if (note.includes("clérigo")) return "cleric";
  if (note.includes("druida")) return "druid";
  if (note.includes("mago")) return "wizard";
  return undefined;
}

export interface Proficiencies {
  weapons: {
    simple: boolean;
    martial: "all" | "light" | "light-or-finesse" | "none";
  };
  armor: Set<"light" | "medium" | "heavy" | "shield">;
}

/** class/*, plus divine order «Protector» and primal order «Guardián». */
export function proficiencies(
  data: CharacterData,
  rules: RulesData,
): Proficiencies {
  const cls = entry(rules, "class", data.choices.classId);
  const armor = new Set(
    (cls?.armorTraining ?? []) as ("light" | "medium" | "heavy" | "shield")[],
  );
  let martial: Proficiencies["weapons"]["martial"] = "none";
  if (cls?.weaponProficiencies.includes("martial")) martial = "all";
  else if (cls?.weaponProficiencies.includes("martial-restricted")) {
    martial = cls.id === "monk" ? "light" : "light-or-finesse";
  }
  if (cls?.id === "cleric" && data.choices.order === "protector") {
    martial = "all";
    armor.add("heavy");
  }
  if (cls?.id === "druid" && data.choices.order === "guardian") {
    martial = "all";
    armor.add("medium");
  }
  return {
    weapons: {
      simple: cls?.weaponProficiencies.includes("simple") ?? false,
      martial,
    },
    armor,
  };
}

export type Weapon = Extract<Equipment, { kind: "weapon" }>;
export type Armor = Extract<Equipment, { kind: "armor" }>;

export function proficientWith(prof: Proficiencies, weapon: Weapon): boolean {
  if (weapon.category === "simple") return prof.weapons.simple;
  const light = weapon.properties.includes("light");
  const finesse = weapon.properties.includes("finesse");
  switch (prof.weapons.martial) {
    case "all":
      return true;
    case "light":
      return light;
    case "light-or-finesse":
      return light || finesse;
    default:
      return false;
  }
}
