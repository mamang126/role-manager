import type { CharacterData, FeatChoice } from "../character";
import type { Ability } from "../schemas";
import {
  entry,
  fixedSpellList,
  proficiencies,
  proficientWith,
  type RulesData,
  type Weapon,
} from "./context";
import { characterSpells } from "./spells";

/*
 * What a character can choose right now, and how many. The assistant draws these lists and
 * the validation checks the choices against the very same ones, so they cannot disagree.
 */

export interface Pick {
  /** How many must be chosen. */
  count: number;
  from: string[];
}

export interface FeatOptions {
  /** Magic Initiate: the lists that can be chosen, and what each offers. */
  lists: ("cleric" | "druid" | "wizard")[];
  cantrips: Pick;
  spells: Pick;
  /** Skilled: skills and tools. */
  proficiencies: Pick;
}

export interface CharacterOptions {
  classSkills?: Pick;
  classTools?: Pick;
  order?: ("protector" | "thaumaturge" | "guardian" | "naturalist")[];
  fightingStyle?: Pick;
  weaponMastery?: Pick;
  expertise?: Pick;
  invocation?: Pick;
  tome?: { cantrips: Pick; rituals: Pick };
  extraLanguage?: Pick;
  cantrips?: Pick;
  spellbook?: Pick;
  spells?: Pick;
  abilityBonus?: Ability[];
  backgroundFeat?: FeatOptions;
  backgroundTool?: Pick;
  lineage?: Pick;
  size?: ("small" | "medium")[];
  lineageAbility?: ("int" | "wis" | "cha")[];
  speciesSkill?: Pick;
  originFeat?: Pick;
  originFeatChoice?: FeatOptions;
  languages: Pick;
}

const spellIds = (rules: RulesData, list: string, level: number) =>
  rules.entries
    .filter(
      (e) =>
        e.type === "spell" && e.level === level && e.classes.includes(list),
    )
    .map((e) => e.id);

/** IDs of the variants and tools a proficiency can be, besides skills. */
export function toolIds(rules: RulesData): string[] {
  const { instruments, gamingSets } = rules.creation.tools;
  return [
    ...rules.entries
      .filter(
        (e) =>
          e.type === "equipment" &&
          e.kind === "tool" &&
          e.id !== "musical-instrument" &&
          e.id !== "gaming-set",
      )
      .map((e) => e.id),
    ...instruments.map((i) => i.id),
    ...gamingSets.map((i) => i.id),
  ];
}

function featOptions(
  rules: RulesData,
  featId: string,
  choice: FeatChoice | undefined,
  fixed: "cleric" | "druid" | "wizard" | undefined,
): FeatOptions | undefined {
  const none: Pick = { count: 0, from: [] };
  if (featId === "magic-initiate") {
    const list = fixed ?? choice?.list;
    return {
      lists: fixed ? [fixed] : ["cleric", "druid", "wizard"],
      cantrips: { count: 2, from: list ? spellIds(rules, list, 0) : [] },
      spells: { count: 1, from: list ? spellIds(rules, list, 1) : [] },
      proficiencies: none,
    };
  }
  if (featId === "skilled") {
    return {
      lists: [],
      cantrips: none,
      spells: none,
      proficiencies: {
        count: 3,
        from: [...Object.keys(rules.creation.skills), ...toolIds(rules)],
      },
    };
  }
  return undefined;
}

export function characterOptions(
  data: CharacterData,
  rules: RulesData,
): CharacterOptions {
  const { choices } = data;
  const { creation } = rules;
  const cls = entry(rules, "class", choices.classId);
  const classData = creation.classes[choices.classId ?? ""];
  const background = entry(rules, "background", choices.backgroundId);
  const species = entry(rules, "species", choices.speciesId);
  const speciesData = creation.species[choices.speciesId ?? ""];
  const allSkills = Object.keys(creation.skills);
  const out: CharacterOptions = {
    languages: {
      count: 2,
      from: creation.languages.standard
        .map((l) => l.id)
        .filter((id) => id !== "comun"),
    },
  };

  if (cls && classData) {
    out.classSkills = {
      count: cls.skillChoices.count,
      from: cls.skillChoices.from.length ? cls.skillChoices.from : allSkills,
    };
    const instruments = creation.tools.instruments.map((i) => i.id);
    if (cls.id === "bard") out.classTools = { count: 3, from: instruments };
    if (cls.id === "monk") {
      out.classTools = {
        count: 1,
        from: [...creation.tools.artisan, ...instruments],
      };
    }
    if (cls.id === "cleric") out.order = ["protector", "thaumaturge"];
    if (cls.id === "druid") out.order = ["naturalist", "guardian"];
    if (cls.id === "fighter") {
      out.fightingStyle = {
        count: 1,
        from: rules.entries
          .filter((e) => e.type === "feat" && e.category === "fighting-style")
          .map((e) => e.id),
      };
    }
    if (classData.weaponMastery > 0) {
      const prof = proficiencies(data, rules);
      out.weaponMastery = {
        count: classData.weaponMastery,
        from: rules.entries
          .filter(
            (e): e is Weapon =>
              e.type === "equipment" &&
              e.kind === "weapon" &&
              proficientWith(prof, e) &&
              // class/barbarian: only melee weapons.
              (cls.id !== "barbarian" || e.melee),
          )
          .map((e) => e.id),
      };
    }
    if (cls.id === "rogue") {
      out.expertise = {
        count: 2,
        from: [
          ...new Set([
            ...choices.classSkills,
            ...(background?.skills ?? []),
            ...(choices.species.skill ? [choices.species.skill] : []),
          ]),
        ],
      };
      out.extraLanguage = {
        count: 1,
        from: [...creation.languages.standard, ...creation.languages.rare]
          .map((l) => l.id)
          .filter(
            (id) =>
              id !== "comun" &&
              id !== "jerga-de-ladrones" &&
              !choices.languages.includes(id),
          ),
      };
    }
    if (classData.invocations > 0) {
      out.invocation = {
        count: classData.invocations,
        from: rules.entries
          .filter((e) => e.type === "rule" && e.category === "invocaciones")
          .map((e) => e.id),
      };
      if (choices.invocation === "pacto-del-grimorio") {
        const spells = rules.entries.filter((e) => e.type === "spell");
        out.tome = {
          cantrips: {
            count: 3,
            from: spells.filter((s) => s.level === 0).map((s) => s.id),
          },
          rituals: {
            count: 2,
            from: spells
              .filter((s) => s.level === 1 && s.ritual)
              .map((s) => s.id),
          },
        };
      }
    }
    if (classData.cantrips > 0) {
      const extra =
        choices.order === "thaumaturge" || choices.order === "naturalist";
      out.cantrips = {
        count: classData.cantrips + (extra ? 1 : 0),
        from: spellIds(rules, cls.id, 0),
      };
    }
    if (classData.spellbook > 0) {
      out.spellbook = {
        count: classData.spellbook,
        from: spellIds(rules, cls.id, 1),
      };
    }
    if (classData.preparedSpells > 0) {
      out.spells = {
        count: classData.preparedSpells,
        from:
          classData.spellbook > 0
            ? choices.spellbook
            : // «Marca del cazador» is already prepared.
              spellIds(rules, cls.id, 1).filter(
                (id) => cls.id !== "ranger" || id !== "hunters-mark",
              ),
      };
    }
  }

  if (background) {
    out.abilityBonus = background.abilityScores;
    const featId = background.feat.slice("feat/".length);
    const feat = featOptions(
      rules,
      featId,
      choices.backgroundFeat,
      fixedSpellList(background),
    );
    if (feat) out.backgroundFeat = feat;
    // Backgrounds whose tool is a choice («elige un tipo de juego»).
    if (background.tool?.es.startsWith("elige un tipo de juego")) {
      out.backgroundTool = {
        count: 1,
        from: creation.tools.gamingSets.map((g) => g.id),
      };
    }
  }

  if (species && speciesData) {
    if (speciesData.lineages.length > 0) {
      out.lineage = { count: 1, from: speciesData.lineages.map((l) => l.id) };
    }
    if (speciesData.sizes.length > 1) out.size = speciesData.sizes;
    if (["elf", "gnome", "tiefling"].includes(species.id)) {
      out.lineageAbility = ["int", "wis", "cha"];
    }
    // species/elf «Sentidos agudos»; species/human «Habilidoso».
    if (species.id === "elf") {
      out.speciesSkill = {
        count: 1,
        from: ["perception", "insight", "survival"],
      };
    }
    if (species.id === "human") {
      out.speciesSkill = { count: 1, from: allSkills };
      out.originFeat = {
        count: 1,
        from: rules.entries
          .filter((e) => e.type === "feat" && e.category === "origin")
          .map((e) => e.id),
      };
      const chosen = choices.species.originFeat;
      if (chosen) {
        const feat = featOptions(
          rules,
          chosen,
          choices.species.originFeatChoice,
          undefined,
        );
        if (feat) out.originFeatChoice = feat;
      }
    }
  }
  return out;
}

/** Spells the character already has from somewhere else than `except`. */
export function spellsFromElsewhere(
  data: CharacterData,
  rules: RulesData,
  except: string,
): Set<string> {
  return new Set(
    characterSpells(data, rules)
      .filter((s) => s.from.ref !== except)
      .map((s) => s.id),
  );
}
