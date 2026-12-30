import {
  breakdown,
  type Breakdown,
  type Part,
} from "@role-manager/game-system";
import type { CharacterData, ItemState } from "../character";
import type { Ability, Equipment } from "../schemas";
import {
  ABILITY_IDS,
  entry,
  hasFeat,
  ownedFeats,
  proficiencies,
  proficientWith,
  type Armor,
  type RulesData,
  type Weapon,
} from "./context";
import { startingInventory } from "./inventory";
import { characterSpells, type SheetSpell } from "./spells";

/*
 * Every number of a level 1 sheet, with its addends. Nothing here is stored: it is computed
 * from the choices and the inventory each time.
 */

export interface SheetAttack {
  id: string;
  name: string;
  ranged: boolean;
  proficient: boolean;
  toHit: Breakdown;
  /** Damage is `dice` plus `bonus.total`; without dice, `bonus.total` is all of it. */
  damage: { dice?: string; bonus: Breakdown; type?: string };
  /** Die when the weapon is held with two hands. */
  versatile?: string;
  properties: string[];
  propertiesText?: string;
  /** Mastery property the character can use with this weapon. */
  mastery?: string;
  /** Things to remember, as keys the interface explains. */
  notes: string[];
}

export interface SheetResource {
  id: string;
  max: number;
  /** A short rest gives everything back, or only a long one. */
  recharge: "short" | "long";
  /** Uses a short rest gives back when the rest needs a long one. */
  shortRegain?: number;
  ref?: string;
  name: string;
}

export interface SheetFeature {
  key: string;
  name: string;
  text: string;
  /** Entry where it is written. */
  ref: string;
}

export interface Sheet {
  classId?: string;
  className?: string;
  speciesName?: string;
  backgroundName?: string;
  level: 1;
  proficiencyBonus: number;
  abilities: Record<Ability, { score: Breakdown; modifier: number }>;
  saves: Record<Ability, { proficient: boolean; value: Breakdown }>;
  skills: {
    id: string;
    ability: Ability;
    proficient: boolean;
    expertise: boolean;
    value: Breakdown;
  }[];
  passivePerception: Breakdown;
  initiative: Breakdown;
  armorClass: Breakdown;
  speed: Breakdown;
  hitPoints: Breakdown;
  hitDie: number;
  size?: "small" | "medium";
  darkvision?: string;
  resistances: string[];
  attacks: SheetAttack[];
  spellcasting: {
    /** Ability of the class, or of the first source of spells. */
    ability?: Ability;
    slots: number;
    slotRecharge: "short" | "long";
    /** Save DC and attack bonus by ability: sources can use different ones. */
    byAbility: Partial<
      Record<Ability, { saveDc: Breakdown; attack: Breakdown }>
    >;
    spells: SheetSpell[];
  };
  resources: SheetResource[];
  features: SheetFeature[];
  proficiencies: {
    weapons: string;
    armor: string[];
    tools: string[];
    languages: string[];
  };
  /** Armor the character should not be wearing, or other problems while playing. */
  warnings: string[];
}

export const modifierOf = (score: number) => Math.floor((score - 10) / 2);

const part = (value: number, source: string, extra?: Partial<Part>): Part => ({
  value,
  source,
  ...extra,
});

const DIE_SIZE = (dice: string) => Number(dice.split("d")[1] ?? 0);

export function deriveSheet(data: CharacterData, rules: RulesData): Sheet {
  const { choices } = data;
  const { creation } = rules;
  const cls = entry(rules, "class", choices.classId);
  const classData = creation.classes[choices.classId ?? ""];
  const species = entry(rules, "species", choices.speciesId);
  const speciesData = creation.species[choices.speciesId ?? ""];
  const lineage = speciesData?.lineages.find(
    (l) => l.id === choices.species.lineage,
  );
  const background = entry(rules, "background", choices.backgroundId);
  const feats = ownedFeats(data, rules);
  const prof = proficiencies(data, rules);
  const pb = creation.proficiencyBonus;
  const inventory: ItemState[] =
    data.state?.inventory ?? startingInventory(data, rules).inventory;

  const classRef = cls ? { ref: `class/${cls.id}`, name: cls.name.es } : {};
  const speciesRef = species
    ? { ref: `species/${species.id}`, name: species.name.es }
    : {};
  const featRef = (id: string) => ({
    ref: `feat/${id}`,
    name: entry(rules, "feat", id)?.name.es ?? id,
  });
  const profPart = part(pb, "proficiency");

  // ----- Abilities ----------------------------------------------------------------------
  const abilities = {} as Sheet["abilities"];
  const mod = {} as Record<Ability, number>;
  for (const a of ABILITY_IDS) {
    const base = choices.abilities.base[a];
    const bonus = choices.abilities.bonus[a];
    const score = breakdown(
      part(base ?? 10, "base"),
      bonus !== undefined &&
        part(bonus, "background", {
          ...(background
            ? {
                ref: `background/${background.id}`,
                name: background.name.es,
              }
            : {}),
        }),
    );
    mod[a] = modifierOf(score.total);
    abilities[a] = { score, modifier: mod[a] };
  }
  const abilityPart = (a: Ability) => part(mod[a], `ability:${a}`);

  // ----- Saves and skills ---------------------------------------------------------------
  const saves = {} as Sheet["saves"];
  for (const a of ABILITY_IDS) {
    const proficient = cls?.savingThrows.includes(a) ?? false;
    saves[a] = {
      proficient,
      value: breakdown(abilityPart(a), proficient && profPart),
    };
  }

  const skilled = new Set<string>([
    ...choices.classSkills,
    ...(background?.skills ?? []),
    ...(choices.species.skill ? [choices.species.skill] : []),
    ...feats
      .filter((f) => f.id === "skilled")
      .flatMap((f) => f.choice?.proficiencies ?? []),
  ]);
  // Divine order «Taumaturgo» and primal order «Naturalista».
  const orderSkills =
    cls?.id === "cleric" && choices.order === "thaumaturge"
      ? ["arcana", "religion"]
      : cls?.id === "druid" && choices.order === "naturalist"
        ? ["arcana", "nature"]
        : [];
  const skills: Sheet["skills"] = Object.entries(creation.skills).map(
    ([id, ability]) => {
      const proficient = skilled.has(id);
      const expertise = proficient && choices.expertise.includes(id);
      return {
        id,
        ability,
        proficient,
        expertise,
        value: breakdown(
          abilityPart(ability),
          proficient && profPart,
          expertise && part(pb, "expertise", classRef),
          orderSkills.includes(id) &&
            part(Math.max(1, mod.wis), "order", classRef),
        ),
      };
    },
  );
  const perception = skills.find((s) => s.id === "perception");
  const passivePerception = breakdown(
    part(10, "base"),
    ...(perception?.value.parts ?? []),
  );

  // ----- Armor --------------------------------------------------------------------------
  const worn = inventory
    .filter((i) => i.equipped && i.quantity > 0)
    .map((i) => entry(rules, "equipment", i.id))
    .filter((e): e is Armor => e?.kind === "armor");
  const armor = worn.find((a) => a.category !== "shield");
  const shield = worn.find((a) => a.category === "shield");
  const warnings: string[] = [];
  if (armor && !prof.armor.has(armor.category as "light")) {
    warnings.push("armor-untrained");
  }
  if (shield && !prof.armor.has("shield")) warnings.push("shield-untrained");
  if (armor?.stealthDisadvantage) warnings.push("stealth-disadvantage");

  const armorRef = (a: Equipment) => ({
    ref: `equipment/${a.id}`,
    name: a.name.es,
  });
  let armorParts: Part[];
  if (armor) {
    const m = /^(\d+)(?: \+ modificador por Des(?: \(máx\. (\d+)\))?)?$/.exec(
      armor.armorClass,
    );
    const addsDex = armor.armorClass.includes("Des");
    const cap = m?.[2] ? Number(m[2]) : Infinity;
    armorParts = [part(Number(m?.[1] ?? 10), "armor", armorRef(armor))];
    if (addsDex) armorParts.push(part(Math.min(mod.dex, cap), "ability:dex"));
    // feat/defense.
    if (hasFeat(feats, "defense")) {
      armorParts.push(part(1, "feat", featRef("defense")));
    }
  } else {
    armorParts = [part(10, "base"), abilityPart("dex")];
    // «Defensa sin armadura» of barbarians, and of monks without a shield.
    if (cls?.id === "barbarian") armorParts.push(abilityPart("con"));
    if (cls?.id === "monk" && !shield) armorParts.push(abilityPart("wis"));
  }
  if (shield && prof.armor.has("shield")) {
    armorParts.push(part(2, "shield", armorRef(shield)));
  }
  const armorClass = breakdown(...armorParts);

  // ----- Speed, initiative, hit points --------------------------------------------------
  const lineageSpeed = lineage?.speed
    ? Number(lineage.speed.es.replace(" m", "").replace(",", "."))
    : undefined;
  const strScore = abilities.str.score.total;
  const speed = breakdown(
    part(lineageSpeed ?? speciesData?.speed ?? 0, "species", speciesRef),
    armor?.strength !== undefined &&
      strScore < armor.strength &&
      part(-3, "armor", armorRef(armor)),
  );
  const initiative = breakdown(
    abilityPart("dex"),
    // feat/alert «Competencia en iniciativa».
    hasFeat(feats, "alert") && part(pb, "feat", featRef("alert")),
  );
  const hitPoints = breakdown(
    part(classData?.hitPoints ?? 0, "class", classRef),
    abilityPart("con"),
    // species/dwarf «Fortaleza enana».
    species?.id === "dwarf" && part(1, "species", speciesRef),
  );

  // ----- Attacks ------------------------------------------------------------------------
  const isMonk = cls?.id === "monk";
  const martialArts = isMonk && !armor && !shield;
  const martialDie = classData?.martialArts;
  const monkWeapon = (w: Weapon) =>
    w.melee && (w.category === "simple" || w.properties.includes("light"));
  const best = (a: Ability, b: Ability): Ability => (mod[b] > mod[a] ? b : a);
  // rule/pacto-del-filo: Charisma with the bonded weapon.
  const pactBlade =
    cls?.id === "warlock" && choices.invocation === "pacto-del-filo";

  const attacks: SheetAttack[] = [];
  const seen = new Set<string>();
  for (const item of inventory) {
    const weapon = entry(rules, "equipment", item.id);
    if (weapon?.kind !== "weapon" || item.quantity <= 0) continue;
    if (seen.has(weapon.id)) continue;
    seen.add(weapon.id);
    const notes: string[] = [];
    let ability: Ability = !weapon.melee
      ? "dex"
      : weapon.properties.includes("finesse")
        ? best("str", "dex")
        : "str";
    let proficient = proficientWith(prof, weapon);
    let dice = weapon.damage.dice;
    if (martialArts && monkWeapon(weapon)) {
      ability = best("str", "dex");
      if (
        martialDie &&
        dice.includes("d") &&
        DIE_SIZE(martialDie) > DIE_SIZE(dice)
      ) {
        dice = martialDie;
      }
    }
    if (pactBlade && weapon.melee) {
      ability = best(ability, "cha");
      proficient = true;
      notes.push("pact-weapon");
    }
    const mastery =
      weapon.mastery && choices.weaponMastery.includes(weapon.id)
        ? weapon.mastery
        : undefined;
    const score = abilities[weapon.melee ? "str" : "dex"].score.total;
    if (weapon.properties.includes("heavy") && score < 13) {
      notes.push("heavy-disadvantage");
    }
    if (cls?.id === "barbarian" && ability === "str") notes.push("rage");
    if (
      cls?.id === "rogue" &&
      (!weapon.melee || weapon.properties.includes("finesse"))
    ) {
      notes.push("sneak-attack");
    }
    if (weapon.melee && hasFeat(feats, "great-weapon-fighting")) {
      notes.push("great-weapon-fighting");
    }
    const versatile = /Versátil \((\d+d\d+)\)/i.exec(
      weapon.propertiesText?.es ?? "",
    )?.[1];
    attacks.push({
      id: weapon.id,
      name: weapon.name.es,
      ranged: !weapon.melee,
      proficient,
      toHit: breakdown(
        abilityPart(ability),
        proficient && profPart,
        // feat/archery.
        !weapon.melee &&
          hasFeat(feats, "archery") &&
          part(2, "feat", featRef("archery")),
      ),
      damage: {
        // The blowgun deals a flat 1 point of damage.
        ...(dice.includes("d") ? { dice } : {}),
        bonus: breakdown(
          !dice.includes("d") && part(Number(dice), "weapon", armorRef(weapon)),
          abilityPart(ability),
        ),
        type: weapon.damage.type,
      },
      ...(versatile ? { versatile } : {}),
      properties: weapon.properties,
      ...(weapon.propertiesText
        ? { propertiesText: weapon.propertiesText.es }
        : {}),
      ...(mastery ? { mastery } : {}),
      notes,
    });
  }

  // term/ataque-sin-armas; class/monk «Artes marciales».
  const fistAbility: Ability = martialArts ? best("str", "dex") : "str";
  const fist =
    martialArts && martialDie
      ? breakdown(abilityPart(fistAbility))
      : breakdown(
          part(1, "base"),
          abilityPart("str"),
          1 + mod.str < 0 && part(-(1 + mod.str), "minimum"),
        );
  attacks.push({
    id: "unarmed",
    name: "",
    ranged: false,
    proficient: true,
    toHit: breakdown(abilityPart(fistAbility), profPart),
    damage: {
      ...(martialArts && martialDie ? { dice: martialDie } : {}),
      bonus: fist,
      type: "bludgeoning",
    },
    properties: [],
    notes: isMonk ? ["martial-arts"] : [],
  });

  // ----- Spells -------------------------------------------------------------------------
  const spells = characterSpells(data, rules);
  const byAbility: Sheet["spellcasting"]["byAbility"] = {};
  const primary = classData?.spellAbility ?? spells[0]?.ability;
  for (const a of new Set([
    ...(primary ? [primary] : []),
    ...spells.map((s) => s.ability),
  ])) {
    byAbility[a] = {
      saveDc: breakdown(part(8, "base"), abilityPart(a), profPart),
      attack: breakdown(abilityPart(a), profPart),
    };
  }

  // ----- Limited resources --------------------------------------------------------------
  const resources: SheetResource[] = [];
  const resource = (
    id: string,
    name: string,
    max: number,
    recharge: "short" | "long",
    ref?: string,
    shortRegain?: number,
  ) => {
    if (max > 0) {
      resources.push({
        id,
        name,
        max,
        recharge,
        ...(ref ? { ref } : {}),
        ...(shortRegain ? { shortRegain } : {}),
      });
    }
  };
  const featureName = (id: string) =>
    cls?.features.find((f) => f.id === id)?.name.es ?? id;
  const traitName = (id: string) =>
    species?.traits.find((t) => t.id === id)?.name.es ?? id;
  const classKey = cls ? `class/${cls.id}` : undefined;
  const speciesKey = species ? `species/${species.id}` : undefined;
  if (classData && cls) {
    resource("rage", featureName("rage"), classData.rages, "long", classKey, 1);
    resource(
      "second-wind",
      featureName("second-wind"),
      classData.secondWind,
      "long",
      classKey,
      1,
    );
    resource(
      "favored-enemy",
      featureName("favored-enemy"),
      classData.favoredEnemy,
      "long",
      classKey,
    );
    if (cls.id === "bard") {
      resource(
        "bardic-inspiration",
        featureName("bardic-inspiration"),
        Math.max(1, mod.cha),
        "long",
        classKey,
      );
    }
    if (cls.id === "sorcerer") {
      resource(
        "innate-sorcery",
        featureName("innate-sorcery"),
        2,
        "long",
        classKey,
      );
    }
    if (cls.id === "paladin") {
      // Five times the level, in hit points.
      resource(
        "lay-on-hands",
        featureName("lay-on-hands"),
        5,
        "long",
        classKey,
      );
    }
    if (cls.id === "wizard") {
      resource(
        "arcane-recovery",
        featureName("arcane-recovery"),
        1,
        "long",
        classKey,
      );
    }
  }
  if (species) {
    const trait = (
      id: string,
      max: number,
      recharge: "short" | "long" = "long",
    ) => resource(id, traitName(id), max, recharge, speciesKey);
    if (species.id === "dragonborn") trait("breath-weapon", pb);
    if (species.id === "dwarf") trait("stonecunning", pb);
    if (species.id === "orc") {
      trait("adrenaline-rush", pb, "short");
      trait("relentless-endurance", 1);
    }
    if (species.id === "goliath" && lineage) {
      resource("giant-ancestry", traitName(lineage.id), pb, "long", speciesKey);
    }
    for (const id of lineage?.spells ?? []) {
      const name = entry(rules, "spell", id)?.name.es ?? id;
      resource(id, name, pb, "long", `spell/${id}`);
    }
  }
  for (const s of spells) {
    if (s.resource?.startsWith("magic-initiate-")) {
      resource(s.resource, s.name, 1, "long", `spell/${s.id}`);
    }
  }

  // ----- Features ------------------------------------------------------------------------
  const features: SheetFeature[] = [];
  for (const f of cls?.features ?? []) {
    features.push({
      key: `class-${f.id}`,
      name: f.name.es,
      text: f.text.es,
      ref: `class/${cls?.id}`,
    });
  }
  // Traits of level 5 are left out; of the options of a lineage, only the chosen one.
  const later = ["draconic-flight", "large-form"];
  const lineageIds = new Set(speciesData?.lineages.map((l) => l.id));
  for (const t of species?.traits ?? []) {
    if (later.includes(t.id)) continue;
    if (lineageIds.has(t.id) && t.id !== lineage?.id) continue;
    const chosen =
      lineage &&
      !lineageIds.has(t.id) &&
      /lineage|legacy|ancestry/.test(t.id) &&
      t.id !== "fey-ancestry"
        ? `\n\n${lineage.name.es}: ${lineage.text.es}`
        : "";
    features.push({
      key: `species-${t.id}`,
      name: t.name.es,
      text: `${t.text.es}${chosen}`,
      ref: `species/${species?.id}`,
    });
  }
  for (const owned of feats) {
    const feat = entry(rules, "feat", owned.id);
    if (!feat) continue;
    features.push({
      key: `feat-${feat.id}`,
      name: feat.name.es,
      text: feat.text.es,
      ref: `feat/${feat.id}`,
    });
  }
  if (cls?.id === "warlock" && choices.invocation) {
    const rule = rules.get("rule", choices.invocation);
    if (rule?.type === "rule") {
      features.push({
        key: `invocation-${rule.id}`,
        name: rule.name.es,
        text: rule.text.es,
        ref: `rule/${rule.id}`,
      });
    }
  }

  // ----- Proficiencies -------------------------------------------------------------------
  const toolName = (id: string) =>
    creation.tools.instruments.find((i) => i.id === id)?.name.es ??
    creation.tools.gamingSets.find((i) => i.id === id)?.name.es ??
    entry(rules, "equipment", id)?.name.es ??
    id;
  const tools = new Set<string>();
  // class/druid and class/rogue name one tool; the others let you choose.
  if (cls?.id === "druid") tools.add(toolName("herbalism-kit"));
  if (cls?.id === "rogue") tools.add(toolName("thieves-tools"));
  for (const id of choices.classTools) tools.add(toolName(id));
  if (background?.tool) {
    tools.add(
      choices.backgroundTool
        ? toolName(choices.backgroundTool)
        : background.tool.es,
    );
  }
  for (const f of feats) {
    if (f.id !== "skilled") continue;
    for (const id of f.choice?.proficiencies ?? []) {
      if (!creation.skills[id]) tools.add(toolName(id));
    }
  }
  const languageName = new Map(
    [...creation.languages.standard, ...creation.languages.rare].map((l) => [
      l.id,
      l.name.es,
    ]),
  );
  const languages = [
    "comun",
    ...choices.languages,
    ...(cls?.id === "druid" ? ["druidico"] : []),
    ...(cls?.id === "rogue" ? ["jerga-de-ladrones"] : []),
    ...(cls?.id === "rogue" && choices.extraLanguage
      ? [choices.extraLanguage]
      : []),
  ].map((id) => languageName.get(id) ?? id);

  const darkvisionTrait = species?.traits.find((t) => t.id === "darkvision");
  const darkvision =
    lineage?.darkvision?.es ??
    /hasta ([\d,]+ m)/.exec(darkvisionTrait?.text.es ?? "")?.[1];
  const resistances = [
    ...(lineage?.resistance ? [lineage.resistance.es.toLowerCase()] : []),
    // species/dwarf «Resistencia enana».
    ...(species?.id === "dwarf" ? ["veneno"] : []),
  ];

  return {
    ...(cls ? { classId: cls.id, className: cls.name.es } : {}),
    ...(species ? { speciesName: species.name.es } : {}),
    ...(background ? { backgroundName: background.name.es } : {}),
    level: 1,
    proficiencyBonus: pb,
    abilities,
    saves,
    skills,
    passivePerception,
    initiative,
    armorClass,
    speed,
    hitPoints,
    hitDie: cls?.hitDie ?? 0,
    ...((choices.species.size ?? speciesData?.sizes.length === 1)
      ? { size: choices.species.size ?? speciesData?.sizes[0] }
      : {}),
    ...(darkvision ? { darkvision } : {}),
    resistances,
    attacks,
    spellcasting: {
      ...(primary ? { ability: primary } : {}),
      slots: classData?.spellSlots ?? 0,
      // class/warlock «Magia del pacto».
      slotRecharge: cls?.id === "warlock" ? "short" : "long",
      byAbility,
      spells,
    },
    resources,
    features,
    proficiencies: {
      weapons: cls?.weaponText.es ?? "",
      armor: [...prof.armor],
      tools: [...tools],
      languages,
    },
    warnings,
  };
}
