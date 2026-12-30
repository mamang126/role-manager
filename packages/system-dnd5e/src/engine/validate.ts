import type { CharacterData, FeatChoice } from "../character";
import { ABILITY_IDS, entry, ownedFeats, type RulesData } from "./context";
import { characterOptions, type FeatOptions, type Pick } from "./options";

/** Steps of the assistant, in the order of the SRD (rule «crear-tu-personaje»). */
export const STEPS = [
  "class",
  "background",
  "species",
  "abilities",
  "spells",
  "equipment",
  "details",
] as const;
export type Step = (typeof STEPS)[number];

/** A choice that is missing or not valid. The interface writes the message for a novice. */
export interface Issue {
  step: Step;
  /** `missing`, `count`, `option`, `duplicate` or a specific one. */
  code: string;
  field: string;
  /** How many are needed and how many there are. */
  expected?: number;
  actual?: number;
  /** IDs that are the problem. */
  ids?: string[];
}

export function validateCharacter(
  data: CharacterData,
  rules: RulesData,
): Issue[] {
  const { choices } = data;
  const { creation } = rules;
  const options = characterOptions(data, rules);
  const issues: Issue[] = [];
  const add = (
    step: Step,
    code: string,
    field: string,
    extra?: Partial<Issue>,
  ) => issues.push({ step, code, field, ...extra });

  const pick = (
    step: Step,
    field: string,
    chosen: readonly string[],
    option: Pick | undefined,
  ) => {
    if (!option) return;
    if (chosen.length !== option.count) {
      add(step, chosen.length === 0 ? "missing" : "count", field, {
        expected: option.count,
        actual: chosen.length,
      });
    }
    const invalid = chosen.filter((id) => !option.from.includes(id));
    if (invalid.length) add(step, "option", field, { ids: invalid });
    const repeated = chosen.filter((id, i) => chosen.indexOf(id) !== i);
    if (repeated.length) add(step, "duplicate", field, { ids: repeated });
  };
  const one = (
    step: Step,
    field: string,
    chosen: string | undefined,
    from: readonly string[] | undefined,
  ) => {
    if (!from) return;
    if (!chosen) add(step, "missing", field);
    else if (!from.includes(chosen)) {
      add(step, "option", field, { ids: [chosen] });
    }
  };
  const feat = (
    step: Step,
    field: string,
    choice: FeatChoice | undefined,
    option: FeatOptions | undefined,
  ) => {
    if (!option) return;
    if (option.lists.length > 0) {
      one(
        step,
        `${field}.list`,
        choice?.list ??
          (option.lists.length === 1 ? option.lists[0] : undefined),
        option.lists,
      );
      one(step, `${field}.ability`, choice?.ability, ["int", "wis", "cha"]);
      pick(step, `${field}.cantrips`, choice?.cantrips ?? [], option.cantrips);
      one(step, `${field}.spell`, choice?.spell, option.spells.from);
    }
    if (option.proficiencies.count > 0) {
      pick(
        step,
        `${field}.proficiencies`,
        choice?.proficiencies ?? [],
        option.proficiencies,
      );
    }
  };

  const classes = Object.keys(creation.classes);
  one("class", "classId", choices.classId, classes);
  one(
    "background",
    "backgroundId",
    choices.backgroundId,
    Object.keys(creation.backgrounds),
  );
  one("species", "speciesId", choices.speciesId, Object.keys(creation.species));

  // ----- Class --------------------------------------------------------------------------
  pick("class", "classSkills", choices.classSkills, options.classSkills);
  pick("class", "classTools", choices.classTools, options.classTools);
  one("class", "order", choices.order, options.order);
  one(
    "class",
    "fightingStyle",
    choices.fightingStyle,
    options.fightingStyle?.from,
  );
  pick("class", "weaponMastery", choices.weaponMastery, options.weaponMastery);
  pick("class", "expertise", choices.expertise, options.expertise);
  one("class", "invocation", choices.invocation, options.invocation?.from);
  if (options.tome) {
    pick(
      "class",
      "tome.cantrips",
      choices.tome?.cantrips ?? [],
      options.tome.cantrips,
    );
    pick(
      "class",
      "tome.rituals",
      choices.tome?.rituals ?? [],
      options.tome.rituals,
    );
  }

  // ----- Background ---------------------------------------------------------------------
  const background = entry(rules, "background", choices.backgroundId);
  feat(
    "background",
    "backgroundFeat",
    choices.backgroundFeat,
    options.backgroundFeat,
  );
  one(
    "background",
    "backgroundTool",
    choices.backgroundTool,
    options.backgroundTool?.from,
  );

  // ----- Species ------------------------------------------------------------------------
  one(
    "species",
    "species.lineage",
    choices.species.lineage,
    options.lineage?.from,
  );
  one("species", "species.size", choices.species.size, options.size);
  one(
    "species",
    "species.ability",
    choices.species.ability,
    options.lineageAbility,
  );
  one(
    "species",
    "species.skill",
    choices.species.skill,
    options.speciesSkill?.from,
  );
  one(
    "species",
    "species.originFeat",
    choices.species.originFeat,
    options.originFeat?.from,
  );
  feat(
    "species",
    "species.originFeatChoice",
    choices.species.originFeatChoice,
    options.originFeatChoice,
  );
  // Two sources of the same feat must pick different spell lists (feat/magic-initiate).
  const magic = ownedFeats(data, rules).filter(
    (f) => f.id === "magic-initiate",
  );
  if (magic.length > 1) {
    const lists = magic.map((f) => f.choice?.list);
    if (lists[0] && lists[0] === lists[1]) {
      add("species", "duplicate", "species.originFeatChoice.list");
    }
  }

  // A skill taken twice is wasted: say so and ask for another one.
  const skillSources: [Step, string, readonly string[]][] = [
    ["background", "backgroundId", background?.skills ?? []],
    ["class", "classSkills", choices.classSkills],
    [
      "species",
      "species.skill",
      choices.species.skill ? [choices.species.skill] : [],
    ],
    [
      "species",
      "species.originFeatChoice.proficiencies",
      (choices.species.originFeatChoice?.proficiencies ?? []).filter(
        (id) => creation.skills[id],
      ),
    ],
  ];
  const taken = new Set<string>();
  for (const [step, field, skills] of skillSources) {
    const again = skills.filter((s) => taken.has(s));
    if (again.length) add(step, "skill-repeated", field, { ids: again });
    for (const s of skills) taken.add(s);
  }

  // ----- Abilities ----------------------------------------------------------------------
  const { method, base, bonus, rolled } = choices.abilities;
  if (!method) add("abilities", "missing", "abilities.method");
  const values = ABILITY_IDS.map((a) => base[a]).filter(
    (v): v is number => v !== undefined,
  );
  if (method && values.length !== 6) {
    add("abilities", "missing", "abilities.base");
  } else if (method === "standard" || method === "roll") {
    const wanted =
      method === "standard" ? creation.standardScores : (rolled ?? []);
    const sorted = (list: readonly number[]) => [...list].sort((a, b) => a - b);
    if (sorted(values).join() !== sorted(wanted).join()) {
      add("abilities", "scores", "abilities.base");
    }
  } else if (method === "pointBuy") {
    const costs = values.map((v) => creation.pointBuy.costs[v]);
    const spent = costs.reduce<number>((sum, c) => sum + (c ?? 0), 0);
    if (costs.includes(undefined) || spent > creation.pointBuy.points) {
      add("abilities", "points", "abilities.base", {
        expected: creation.pointBuy.points,
        actual: spent,
      });
    }
  }
  if (options.abilityBonus) {
    const given = Object.entries(bonus);
    const amounts = given
      .map(([, v]) => v)
      .sort((a, b) => (b ?? 0) - (a ?? 0))
      .join();
    const allowed = options.abilityBonus as string[];
    if (given.length === 0) add("abilities", "missing", "abilities.bonus");
    else if (
      !["2,1", "1,1,1"].includes(amounts) ||
      given.some(([a]) => !allowed.includes(a))
    ) {
      add("abilities", "bonus", "abilities.bonus");
    }
  }

  // ----- Spells -------------------------------------------------------------------------
  pick("spells", "cantrips", choices.cantrips, options.cantrips);
  pick("spells", "spellbook", choices.spellbook, options.spellbook);
  pick("spells", "spells", choices.spells, options.spells);
  const classRef = `class/${choices.classId}`;
  // Spells picked for the class that the species or a feat already give.
  const elsewhere = new Set(
    ownedFeats(data, rules)
      .flatMap((f) => [
        ...(f.choice?.cantrips ?? []),
        ...(f.choice?.spell ? [f.choice.spell] : []),
      ])
      .concat(
        creation.species[choices.speciesId ?? ""]?.lineages.find(
          (l) => l.id === choices.species.lineage,
        )?.cantrips ?? [],
        choices.speciesId === "tiefling" ? ["thaumaturgy"] : [],
      ),
  );
  if (entry(rules, "class", choices.classId) && classRef) {
    for (const [field, chosen] of [
      ["cantrips", choices.cantrips],
      ["spells", choices.spells],
    ] as const) {
      const again = chosen.filter((id) => elsewhere.has(id));
      if (again.length) add("spells", "spell-repeated", field, { ids: again });
    }
  }

  // ----- Equipment and details ----------------------------------------------------------
  one(
    "equipment",
    "classEquipment",
    choices.classEquipment,
    creation.classes[choices.classId ?? ""]?.equipment.map((o) => o.option),
  );
  one(
    "equipment",
    "backgroundEquipment",
    choices.backgroundEquipment,
    creation.backgrounds[choices.backgroundId ?? ""]?.equipment.map(
      (o) => o.option,
    ),
  );
  pick("details", "languages", choices.languages, options.languages);
  one(
    "details",
    "extraLanguage",
    choices.extraLanguage,
    options.extraLanguage?.from,
  );
  if (
    choices.alignment &&
    !creation.alignments.some((a) => a.id === choices.alignment)
  ) {
    add("details", "option", "alignment");
  }
  if (!data.name.trim()) add("details", "missing", "name");
  return issues;
}
