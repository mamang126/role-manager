import type { CharacterData, Choices, FeatChoice } from "../character";
import type { Ability } from "../schemas";
import { ABILITY_IDS, entry, type RulesData } from "./context";
import { characterOptions, type FeatOptions, type Pick } from "./options";

/*
 * «The recommended option» of every choice, and the quick path that takes them all. What the
 * SRD recommends comes from the creation data; where it says nothing, the project's choice
 * is the one with the fewest extra decisions, and the interface says why.
 */

export const RECOMMENDED_CLASS = "fighter";
export const RECOMMENDED_SPECIES = "dwarf";
export const RECOMMENDED_ALIGNMENT = "neutral-bueno";

const PREFERRED_LINEAGE: Record<string, string> = {
  dragonborn: "rojo",
  elf: "elfo-de-los-bosques",
  gnome: "forest-gnome",
  goliath: "stones-endurance",
  tiefling: "infernal",
};

const MAGIC_INITIATE: Record<
  "cleric" | "druid" | "wizard",
  { ability: "int" | "wis"; cantrips: string[]; spells: string[] }
> = {
  cleric: {
    ability: "wis",
    cantrips: ["guidance", "sacred-flame", "light", "spare-the-dying"],
    spells: ["healing-word", "bless", "sanctuary"],
  },
  druid: {
    ability: "wis",
    cantrips: ["guidance", "produce-flame", "druidcraft", "mending"],
    spells: ["healing-word", "cure-wounds", "longstrider"],
  },
  wizard: {
    ability: "int",
    cantrips: ["fire-bolt", "light", "mage-hand", "shocking-grasp"],
    spells: ["shield", "magic-missile", "mage-armor"],
  },
};

/** The first `count` of the preferred ones that can be taken, completed from the list. */
function choose(
  option: Pick,
  preferred: readonly string[],
  taken: ReadonlySet<string> = new Set(),
): string[] {
  return [...new Set([...preferred, ...option.from])]
    .filter((id) => option.from.includes(id) && !taken.has(id))
    .slice(0, option.count);
}

/** Recommended class skills: perception first, then the best abilities of the class. */
function recommendedSkills(
  data: CharacterData,
  rules: RulesData,
  option: Pick,
): string[] {
  const { choices } = data;
  const background = entry(rules, "background", choices.backgroundId);
  const array = rules.creation.classes[choices.classId ?? ""]?.standardArray;
  const score = (skill: string) => {
    const ability = rules.creation.skills[skill];
    return (ability && array?.[ability]) ?? 10;
  };
  const preferred = [
    "perception",
    ...[...option.from].sort((a, b) => score(b) - score(a)),
  ];
  const taken = new Set([
    ...(background?.skills ?? []),
    ...(choices.species.skill ? [choices.species.skill] : []),
    ...(choices.species.originFeatChoice?.proficiencies ?? []),
  ]);
  return choose(option, preferred, taken);
}

/** +2 to what the class uses most, +1 to the next, among the background's abilities. */
export function recommendedBonus(
  data: CharacterData,
  rules: RulesData,
): Partial<Record<Ability, number>> {
  const background = entry(rules, "background", data.choices.backgroundId);
  const cls = entry(rules, "class", data.choices.classId);
  if (!background) return {};
  const array =
    rules.creation.classes[data.choices.classId ?? ""]?.standardArray;
  const weight = (a: Ability) =>
    (array?.[a] ?? 10) +
    (cls?.primaryAbilities.includes(a) ? 100 : 0) +
    (a === "con" ? 0.5 : 0);
  const [first, second] = [...background.abilityScores].sort(
    (a, b) => weight(b) - weight(a),
  );
  return first && second ? { [first]: 2, [second]: 1 } : {};
}

export function recommendedBackground(
  data: CharacterData,
  rules: RulesData,
): string | undefined {
  const cls = entry(rules, "class", data.choices.classId);
  const ability = cls?.primaryAbilities[0];
  return ability ? rules.creation.backgroundByAbility[ability] : undefined;
}

function featChoice(
  option: FeatOptions,
  current: FeatChoice | undefined,
  taken: ReadonlySet<string>,
  skillsTaken: ReadonlySet<string>,
  usedList: string | undefined,
): FeatChoice {
  const choice: FeatChoice = current
    ? structuredClone(current)
    : { cantrips: [], proficiencies: [] };
  if (option.lists.length > 0) {
    choice.list ??= option.lists.find((l) => l !== usedList) ?? option.lists[0];
    const preset = MAGIC_INITIATE[choice.list ?? "cleric"];
    choice.ability ??= preset.ability;
    if (choice.cantrips.length === 0) {
      choice.cantrips = choose(option.cantrips, preset.cantrips, taken);
    }
    choice.spell ??= choose(option.spells, preset.spells, taken)[0];
  }
  if (option.proficiencies.count > 0 && choice.proficiencies.length === 0) {
    choice.proficiencies = choose(
      option.proficiencies,
      [
        "perception",
        "stealth",
        "insight",
        "investigation",
        "athletics",
        "persuasion",
        "survival",
      ],
      skillsTaken,
    );
  }
  return choice;
}

/** The options of a feat are those of the list, so the list has to be set first. */
function withList(
  current: FeatChoice | undefined,
  option: FeatOptions | undefined,
  usedList: string | undefined,
): FeatChoice | undefined {
  if (!option || option.lists.length === 0) return current;
  const list =
    current?.list ??
    option.lists.find((l) => l !== usedList) ??
    option.lists[0];
  return { cantrips: [], proficiencies: [], ...current, list };
}

/**
 * Fills every choice that is still empty with the recommended one. What the player already
 * chose is kept. `name` is used only if the character has none.
 */
export function applyRecommendations(
  input: CharacterData,
  rules: RulesData,
  name?: string,
): CharacterData {
  const data: CharacterData = structuredClone(input);
  const choices: Choices = data.choices;
  const { creation } = rules;
  const options = () => characterOptions(data, rules);

  choices.classId ??= RECOMMENDED_CLASS;
  const suggestedBackground = recommendedBackground(data, rules);
  if (suggestedBackground) choices.backgroundId ??= suggestedBackground;
  choices.speciesId ??= RECOMMENDED_SPECIES;
  const classData = creation.classes[choices.classId];
  const species = creation.species[choices.speciesId];

  // ----- Abilities ----------------------------------------------------------------------
  const abilities = choices.abilities;
  abilities.method ??= "standard";
  if (abilities.method === "standard" && classData) {
    if (ABILITY_IDS.some((a) => abilities.base[a] === undefined)) {
      abilities.base = { ...classData.standardArray };
    }
  }
  if (Object.keys(abilities.bonus).length === 0) {
    abilities.bonus = recommendedBonus(data, rules);
  }

  // ----- Species ------------------------------------------------------------------------
  const o = options();
  if (o.lineage) {
    choices.species.lineage ??= choose(o.lineage, [
      PREFERRED_LINEAGE[choices.speciesId] ?? "",
    ])[0];
  }
  if (o.size) {
    choices.species.size ??= o.size.includes("medium") ? "medium" : "small";
  }
  if (o.lineageAbility) {
    const score = (a: Ability) =>
      (abilities.base[a] ?? 10) + (abilities.bonus[a] ?? 0);
    choices.species.ability ??= [...o.lineageAbility].sort(
      (a, b) => score(b) - score(a),
    )[0];
  }
  const background = entry(rules, "background", choices.backgroundId);
  const backgroundSkills = new Set(background?.skills ?? []);
  if (o.speciesSkill) {
    choices.species.skill ??= choose(
      o.speciesSkill,
      ["perception", "insight", "survival"],
      new Set([...backgroundSkills, ...choices.classSkills]),
    )[0];
  }
  if (o.originFeat) {
    choices.species.originFeat ??= creation.recommendations.humanFeat;
  }

  // ----- Class --------------------------------------------------------------------------
  const c = options();
  if (c.order) {
    choices.order ??= c.order.find(
      (x) => x === "protector" || x === "guardian",
    );
  }
  if (c.fightingStyle) {
    choices.fightingStyle ??= creation.recommendations.fightingStyle;
  }
  if (c.invocation) choices.invocation ??= "armadura-de-sombras";
  if (c.classSkills && choices.classSkills.length === 0) {
    choices.classSkills = recommendedSkills(data, rules, c.classSkills);
  }
  if (c.classTools && choices.classTools.length === 0) {
    choices.classTools = choose(c.classTools, ["laud", "flauta", "tambor"]);
  }
  const b = options();
  if (b.backgroundTool) {
    choices.backgroundTool ??= choose(b.backgroundTool, ["dados"])[0];
  }
  choices.classEquipment ??= "A";
  choices.backgroundEquipment ??= "A";
  if (c.weaponMastery && choices.weaponMastery.length === 0) {
    const owned =
      classData?.equipment
        .find((e) => e.option === choices.classEquipment)
        ?.items.flatMap((i) => ("id" in i ? [i.id] : [])) ?? [];
    choices.weaponMastery = choose(c.weaponMastery, owned);
  }

  // ----- Spells and feats ---------------------------------------------------------------
  const lineage = species?.lineages.find(
    (l) => l.id === choices.species.lineage,
  );
  const fromSpecies = new Set([
    ...(lineage?.cantrips ?? []),
    ...(lineage?.spells ?? []),
    ...(choices.speciesId === "tiefling" ? ["thaumaturgy"] : []),
    ...(choices.classId === "druid" ? ["speak-with-animals"] : []),
    ...(choices.classId === "ranger" ? ["hunters-mark"] : []),
  ]);
  const s = options();
  if (s.cantrips && choices.cantrips.length === 0) {
    choices.cantrips = choose(
      s.cantrips,
      classData?.recommendedCantrips ?? [],
      fromSpecies,
    );
  }
  if (s.spellbook && choices.spellbook.length === 0) {
    choices.spellbook = choose(
      s.spellbook,
      classData?.recommendedSpells ?? [],
      fromSpecies,
    );
  }
  const p = options();
  if (p.spells && choices.spells.length === 0) {
    choices.spells = choose(
      p.spells,
      classData?.recommendedSpells ?? [],
      fromSpecies,
    );
  }
  if (p.tome && !choices.tome) {
    choices.tome = {
      cantrips: choose(
        p.tome.cantrips,
        ["guidance", "light", "mage-hand"],
        new Set([...fromSpecies, ...choices.cantrips]),
      ),
      rituals: choose(
        p.tome.rituals,
        ["detect-magic", "find-familiar"],
        new Set(choices.spells),
      ),
    };
  }
  const taken = new Set([
    ...fromSpecies,
    ...choices.cantrips,
    ...choices.spells,
    ...choices.spellbook,
  ]);
  const skillsTaken = new Set([
    ...backgroundSkills,
    ...choices.classSkills,
    ...(choices.species.skill ? [choices.species.skill] : []),
  ]);
  const listed = withList(
    choices.backgroundFeat,
    options().backgroundFeat,
    undefined,
  );
  // An explicit `undefined` is not JSON: the key is set only when there is a value.
  if (listed) choices.backgroundFeat = listed;
  const f = options();
  if (f.backgroundFeat) {
    choices.backgroundFeat = featChoice(
      f.backgroundFeat,
      choices.backgroundFeat,
      taken,
      skillsTaken,
      undefined,
    );
    for (const id of choices.backgroundFeat.cantrips) taken.add(id);
    if (choices.backgroundFeat.spell) taken.add(choices.backgroundFeat.spell);
  }
  const origin = withList(
    choices.species.originFeatChoice,
    options().originFeatChoice,
    choices.backgroundFeat?.list,
  );
  if (origin) choices.species.originFeatChoice = origin;
  const g = options();
  if (g.originFeatChoice) {
    choices.species.originFeatChoice = featChoice(
      g.originFeatChoice,
      choices.species.originFeatChoice,
      taken,
      skillsTaken,
      choices.backgroundFeat?.list,
    );
  }

  // ----- After everything that gives skills ----------------------------------------------
  const e = options();
  if (e.expertise && choices.expertise.length === 0) {
    choices.expertise = choose(e.expertise, creation.recommendations.expertise);
  }
  if (choices.languages.length === 0) {
    choices.languages = choose(e.languages, ["elfo", "enano"]);
  }
  const last = options();
  if (last.extraLanguage) {
    choices.extraLanguage ??= choose(last.extraLanguage, ["gnomo"])[0];
  }
  choices.alignment ??= RECOMMENDED_ALIGNMENT;
  if (!data.name.trim() && name) data.name = name;
  return data;
}
