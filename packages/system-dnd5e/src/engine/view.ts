import type { CharacterData, FeatChoice } from "../character";
import type { Ability } from "../schemas";
import { entry, type RulesData } from "./context";
import { characterOptions, type FeatOptions, type Pick } from "./options";
import {
  applyRecommendations,
  RECOMMENDED_ALIGNMENT,
  RECOMMENDED_CLASS,
  RECOMMENDED_SPECIES,
  recommendedBackground,
  recommendedBonus,
} from "./recommend";
import { STEPS, validateCharacter, type Issue, type Step } from "./validate";

/*
 * What the assistant shows: the steps that apply and, for each choice, its options with a
 * name, what the manual says about it and whether it is the recommended one.
 */

export interface Option {
  id: string;
  /** Empty when the interface names it itself (skills, abilities, sizes, orders). */
  name: string;
  /** Text of the manual about it, when there is one. */
  description?: string;
  /** Entry to read more, as `type/id`. */
  ref?: string;
  recommended?: boolean;
  /** Already given by another choice. */
  taken?: boolean;
  /** For classes: how hard the SRD says it is. */
  complexity?: "low" | "medium" | "high";
  /** What choosing it gives, for entries the manual does not sum up in a sentence. */
  facts?: {
    abilities?: Ability[];
    skills?: string[];
    feat?: string;
    tool?: string;
    speed?: string;
    size?: string;
    traits?: string[];
    mastery?: string;
  };
}

export interface Field {
  /** Path inside the choices: `classSkills`, `species.lineage`… */
  id: string;
  step: Step;
  /** How many must be chosen. */
  count: number;
  /** The stored value is a list, even if only one must be chosen. */
  multiple: boolean;
  options: Option[];
}

export interface AssistantView {
  steps: { id: Step; visible: boolean; issues: Issue[] }[];
  fields: Field[];
  creation: {
    standardScores: number[];
    standardArray?: Partial<Record<string, number>>;
    pointBuy: { points: number; costs: Record<string, number> };
    bonusAbilities: string[];
    recommendedBonus: Partial<Record<string, number>>;
  };
}

const LIST_FIELDS = new Set([
  "classSkills",
  "classTools",
  "expertise",
  "languages",
  "weaponMastery",
  "cantrips",
  "spells",
  "spellbook",
  "tome.cantrips",
  "tome.rituals",
  "backgroundFeat.cantrips",
  "backgroundFeat.proficiencies",
  "species.originFeatChoice.cantrips",
  "species.originFeatChoice.proficiencies",
]);

/** The first paragraph, and the next one if the first only announces a list. */
const firstParagraph = (text: string | undefined) => {
  const [first, second] = text?.split("\n\n") ?? [];
  return first?.endsWith(":") && second ? `${first} ${second}` : first;
};

export function assistantView(
  data: CharacterData,
  rules: RulesData,
): AssistantView {
  const { choices } = data;
  const { creation } = rules;
  const options = characterOptions(data, rules);
  const fields: Field[] = [];
  // What the quick path would take from here, to mark it on each list.
  const onlyList = (feat: FeatChoice | undefined) =>
    feat?.list
      ? { list: feat.list, cantrips: [], proficiencies: [] }
      : undefined;
  const originFeatChoice = onlyList(choices.species.originFeatChoice);
  const suggested = applyRecommendations(
    {
      ...data,
      choices: {
        ...choices,
        classSkills: [],
        classTools: [],
        cantrips: [],
        spells: [],
        spellbook: [],
        expertise: [],
        weaponMastery: [],
        languages: [],
        extraLanguage: undefined,
        tome: undefined,
        backgroundFeat: onlyList(choices.backgroundFeat),
        species: {
          ...choices.species,
          originFeatChoice,
        },
      },
    },
    rules,
  ).choices;

  const fromEntry = (type: string, id: string): Option => {
    const found = rules.get(type, id);
    const text = found && "text" in found ? found.text?.es : undefined;
    const description = firstParagraph(text);
    return {
      id,
      name: found?.name.es ?? id,
      ref: `${type}/${id}`,
      ...(description ? { description } : {}),
    };
  };
  const vocabulary = (id: string): Option => {
    if (creation.skills[id]) {
      return { id, name: "", description: creation.skillUses[id]?.es };
    }
    const variant = [
      ...creation.tools.instruments,
      ...creation.tools.gamingSets,
    ].find((v) => v.id === id);
    return variant ? { id, name: variant.name.es } : fromEntry("equipment", id);
  };
  const allLanguages = [
    ...creation.languages.standard,
    ...creation.languages.rare,
  ];
  const language = (id: string): Option => ({
    id,
    name: allLanguages.find((l) => l.id === id)?.name.es ?? id,
  });
  const bare = (id: string): Option => ({ id, name: "" });
  const spell = (id: string) => fromEntry("spell", id);

  const field = (
    step: Step,
    id: string,
    count: number,
    list: Option[],
    recommended: readonly (string | undefined)[] = [],
    taken: readonly string[] = [],
  ) => {
    fields.push({
      id,
      step,
      count,
      multiple: LIST_FIELDS.has(id),
      options: list.map((o) => ({
        ...o,
        ...(recommended.includes(o.id) ? { recommended: true } : {}),
        ...(taken.includes(o.id) ? { taken: true } : {}),
      })),
    });
  };
  const picked = (
    step: Step,
    id: string,
    option: Pick | undefined,
    build: (id: string) => Option,
    recommended: readonly (string | undefined)[] = [],
    taken: readonly string[] = [],
  ) => {
    if (!option) return;
    field(step, id, option.count, option.from.map(build), recommended, taken);
  };
  const feat = (
    step: Step,
    prefix: string,
    option: FeatOptions | undefined,
    suggestion: FeatChoice | undefined,
    otherSkills: readonly string[],
  ) => {
    if (!option) return;
    if (option.lists.length > 0) {
      if (option.lists.length > 1) {
        field(
          step,
          `${prefix}.list`,
          1,
          option.lists.map((id) => fromEntry("class", id)),
          [suggestion?.list],
        );
      }
      field(step, `${prefix}.ability`, 1, ["int", "wis", "cha"].map(bare), [
        suggestion?.ability,
      ]);
      picked(
        step,
        `${prefix}.cantrips`,
        option.cantrips,
        spell,
        suggestion?.cantrips,
      );
      picked(step, `${prefix}.spell`, option.spells, spell, [
        suggestion?.spell,
      ]);
    }
    if (option.proficiencies.count > 0) {
      picked(
        step,
        `${prefix}.proficiencies`,
        option.proficiencies,
        vocabulary,
        suggestion?.proficiencies,
        otherSkills,
      );
    }
  };

  const background = entry(rules, "background", choices.backgroundId);
  const backgroundOption = (id: string): Option => {
    const b = entry(rules, "background", id);
    return {
      ...fromEntry("background", id),
      ...(b
        ? {
            facts: {
              abilities: b.abilityScores,
              skills: b.skills,
              feat:
                entry(rules, "feat", b.feat.slice("feat/".length))?.name.es ??
                "",
              ...(b.tool ? { tool: b.tool.es } : {}),
            },
          }
        : {}),
    };
  };
  const speciesOption = (id: string): Option => {
    const s = entry(rules, "species", id);
    return {
      ...fromEntry("species", id),
      ...(s
        ? {
            facts: {
              speed: s.speed.es,
              size: s.size.es,
              traits: s.traits.map((trait) => trait.name.es),
            },
          }
        : {}),
    };
  };
  const weaponOption = (id: string): Option => {
    const e = entry(rules, "equipment", id);
    return {
      ...fromEntry("equipment", id),
      ...(e?.kind === "weapon" && e.mastery
        ? { facts: { mastery: e.mastery } }
        : {}),
    };
  };

  // ----- Class --------------------------------------------------------------------------
  field(
    "class",
    "classId",
    1,
    Object.entries(creation.classes).map(([id, c]) => ({
      ...fromEntry("class", id),
      description: c.likes.es,
      complexity: c.complexity,
    })),
    [RECOMMENDED_CLASS],
  );
  const bg = background?.skills ?? [];
  const species = choices.species.skill ? [choices.species.skill] : [];
  picked(
    "class",
    "classSkills",
    options.classSkills,
    vocabulary,
    suggested.classSkills,
    [...bg, ...species],
  );
  picked(
    "class",
    "classTools",
    options.classTools,
    vocabulary,
    suggested.classTools,
  );
  if (options.order) {
    field("class", "order", 1, options.order.map(bare), [suggested.order]);
  }
  picked(
    "class",
    "fightingStyle",
    options.fightingStyle,
    (id) => fromEntry("feat", id),
    [suggested.fightingStyle],
  );
  picked(
    "class",
    "weaponMastery",
    options.weaponMastery,
    weaponOption,
    suggested.weaponMastery,
  );
  picked(
    "class",
    "expertise",
    options.expertise,
    vocabulary,
    suggested.expertise,
  );
  picked(
    "class",
    "invocation",
    options.invocation,
    (id) => fromEntry("rule", id),
    [suggested.invocation],
  );
  if (options.tome) {
    picked(
      "class",
      "tome.cantrips",
      options.tome.cantrips,
      spell,
      suggested.tome?.cantrips,
    );
    picked(
      "class",
      "tome.rituals",
      options.tome.rituals,
      spell,
      suggested.tome?.rituals,
    );
  }

  // ----- Background ---------------------------------------------------------------------
  field(
    "background",
    "backgroundId",
    1,
    Object.keys(creation.backgrounds).map(backgroundOption),
    [recommendedBackground(data, rules)],
  );
  feat(
    "background",
    "backgroundFeat",
    options.backgroundFeat,
    suggested.backgroundFeat,
    [],
  );
  picked("background", "backgroundTool", options.backgroundTool, vocabulary, [
    suggested.backgroundTool,
  ]);

  // ----- Species ------------------------------------------------------------------------
  field(
    "species",
    "speciesId",
    1,
    Object.keys(creation.species).map(speciesOption),
    [RECOMMENDED_SPECIES],
  );
  const lineages = creation.species[choices.speciesId ?? ""]?.lineages ?? [];
  picked(
    "species",
    "species.lineage",
    options.lineage,
    (id) => {
      const lineage = lineages.find((x) => x.id === id);
      return {
        id,
        name: lineage?.name.es ?? id,
        description: lineage?.text.es,
      };
    },
    [suggested.species.lineage],
  );
  if (options.size) {
    field("species", "species.size", 1, options.size.map(bare), [
      suggested.species.size,
    ]);
  }
  if (options.lineageAbility) {
    field("species", "species.ability", 1, options.lineageAbility.map(bare), [
      suggested.species.ability,
    ]);
  }
  picked(
    "species",
    "species.skill",
    options.speciesSkill,
    vocabulary,
    [suggested.species.skill],
    [...bg, ...choices.classSkills],
  );
  picked(
    "species",
    "species.originFeat",
    options.originFeat,
    (id) => fromEntry("feat", id),
    [suggested.species.originFeat],
  );
  feat(
    "species",
    "species.originFeatChoice",
    options.originFeatChoice,
    suggested.species.originFeatChoice,
    [...bg, ...choices.classSkills, ...species],
  );

  // ----- Spells -------------------------------------------------------------------------
  const given = [
    ...(choices.backgroundFeat?.cantrips ?? []),
    ...(choices.backgroundFeat?.spell ? [choices.backgroundFeat.spell] : []),
    ...(lineages.find((l) => l.id === choices.species.lineage)?.cantrips ?? []),
    ...(choices.speciesId === "tiefling" ? ["thaumaturgy"] : []),
  ];
  picked(
    "spells",
    "cantrips",
    options.cantrips,
    spell,
    suggested.cantrips,
    given,
  );
  picked(
    "spells",
    "spellbook",
    options.spellbook,
    spell,
    suggested.spellbook,
    given,
  );
  picked("spells", "spells", options.spells, spell, suggested.spells, given);

  // ----- Equipment and details ----------------------------------------------------------
  const equipment = (id: "classEquipment" | "backgroundEquipment") => {
    const list =
      id === "classEquipment"
        ? entry(rules, "class", choices.classId)?.startingEquipment
        : background?.equipment;
    if (!list) return;
    field(
      "equipment",
      id,
      1,
      list.map((e) => ({
        id: e.option,
        name: e.option,
        description: e.text.es,
      })),
      ["A"],
    );
  };
  equipment("classEquipment");
  equipment("backgroundEquipment");
  picked(
    "details",
    "languages",
    options.languages,
    language,
    suggested.languages,
  );
  picked("details", "extraLanguage", options.extraLanguage, language, [
    suggested.extraLanguage,
  ]);
  field(
    "details",
    "alignment",
    1,
    creation.alignments.map((a) => ({
      id: a.id,
      name: a.name.es,
      description: a.text.es,
    })),
    [RECOMMENDED_ALIGNMENT],
  );

  const issues = validateCharacter(data, rules);
  const spellFields = fields.some((f) => f.step === "spells");
  const array = creation.classes[choices.classId ?? ""]?.standardArray;
  return {
    steps: STEPS.map((id) => ({
      id,
      visible: id !== "spells" || spellFields,
      issues: issues.filter((i) => i.step === id),
    })),
    fields,
    creation: {
      standardScores: creation.standardScores,
      ...(array ? { standardArray: array } : {}),
      pointBuy: creation.pointBuy,
      bonusAbilities: options.abilityBonus ?? [],
      recommendedBonus: recommendedBonus(data, rules),
    },
  };
}
