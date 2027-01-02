import type { CharacterData, ItemState } from "../character";
import { stateSchema } from "../character";
import type { Ability, Spell } from "../schemas";
import { entry, hasFeat, ownedFeats, type RulesData } from "./context";
import { characterEffects, SPELL_DICE, spellEffectId } from "./effects";
import { startingInventory } from "./inventory";
import { rollFromSheet, type RollCheck } from "./rolls";
import { deriveSheet, type SheetAttack } from "./sheet";
import type { SheetSpell } from "./spells";

/*
 * «¿Qué puedo hacer en mi turno?» (PV-2): what the sheet allows, grouped as the rules group a
 * turn, with why something is not available right now. It does not look at the board: ranges,
 * targets and cover are for the table to judge. What the player has already spent this turn is
 * marked by hand in the interface.
 */

export type TurnStatus = "ok" | "down" | "stable" | "dead" | "incapacitated";

export type TurnReason =
  | "dead"
  | "unconscious"
  | "incapacitated"
  | "speed-zero"
  | "no-uses"
  | "no-slots"
  /** rule/lanzar-conjuros: no spells in armor without training. */
  | "armor-untrained"
  | "heavy-armor"
  /** Martial arts need no armor and no shield. */
  | "armored"
  /** Casting takes minutes: not something for a turn of combat. */
  | "takes-too-long";

export type TurnPurpose =
  | "attack"
  | "damage"
  | "two-handed"
  | "check"
  | "healing"
  | "temp-hp"
  | "extra"
  | "reduce";

export interface TurnRoll {
  check: RollCheck;
  /** What the server will roll for `check`, to show it before rolling. */
  formula: string;
  purpose: TurnPurpose;
  /** Weapon, when one option offers several. */
  name?: string;
}

export interface TurnOption {
  /** Stable inside a character: `weapon:dagger`, `spell:bless`, `basic:dash`. */
  id: string;
  kind: "weapon" | "spell" | "feature" | "item" | "basic";
  /** The interface explains it under this key. Without it, `text` explains it. */
  key?: string;
  /** Name from the manual. */
  name?: string;
  /** Entry to read more, as `type/id`. */
  ref?: string;
  /** What the manual says about it. */
  text?: string;
  rolls: TurnRoll[];
  /** Saving throw the target makes. */
  save?: { abilities: Ability[]; dc: number };
  range?: string;
  /** Moment a bonus action or a reaction needs, as the spell writes it. */
  trigger?: string;
  cost?: {
    /** Uses of its own: spending one does not need a spell slot. */
    resource?: { id: string; max: number; left: number };
    slot?: { max: number; left: number };
    quantity?: number;
  };
  /** Things to remember, as keys the interface explains. */
  notes: string[];
  /** Metres to move. */
  distance?: number;
  /** Damage type of a weapon, as a vocabulary id. */
  damageType?: string;
  unavailable?: TurnReason;
}

export interface TurnWarning {
  key:
    | "attack-disadvantage"
    | "attack-advantage"
    | "check-disadvantage"
    | "charmed"
    | "exhaustion"
    | "armor-untrained";
  conditions?: string[];
  value?: number;
}

export interface TurnHelp {
  status: TurnStatus;
  /** Metres this turn, after conditions and exhaustion. */
  speed: number;
  warnings: TurnWarning[];
  /** Before anything else, when the turn begins. */
  start: TurnOption[];
  action: TurnOption[];
  bonus: TurnOption[];
  movement: TurnOption[];
  reaction: TurnOption[];
  /** Not an action: added to an attack that hits. */
  onHit: TurnOption[];
}

const INCAPACITATING = [
  "incapacitated",
  "paralyzed",
  "petrified",
  "stunned",
  "unconscious",
];
const STOPPING = [
  "grappled",
  "paralyzed",
  "petrified",
  "restrained",
  "unconscious",
];

/** Actions everybody has, with the entry that explains them and what they may roll. */
const BASIC: {
  key: string;
  ref: string;
  skills?: string[];
}[] = [
  { key: "dash", ref: "term/correr" },
  { key: "disengage", ref: "term/destrabarse" },
  { key: "dodge", ref: "term/esquivar" },
  { key: "help", ref: "term/ayudar", skills: ["medicine"] },
  { key: "hide", ref: "term/esconderse", skills: ["stealth"] },
  {
    key: "search",
    ref: "term/buscar",
    skills: ["perception", "insight", "medicine", "survival"],
  },
  {
    key: "study",
    ref: "term/estudiar",
    skills: ["arcana", "history", "investigation", "nature", "religion"],
  },
  {
    key: "influence",
    ref: "term/influir",
    skills: [
      "deception",
      "intimidation",
      "performance",
      "persuasion",
      "animal-handling",
    ],
  },
  { key: "ready", ref: "term/preparar-una-accion" },
  { key: "utilize", ref: "term/utilizar" },
];

/** Objects of the bag that are used in a turn. */
const ITEMS: Record<string, { slot: "action" | "bonus"; notes: string[] }> = {
  "potion-of-healing": { slot: "bonus", notes: [] },
  antitoxin: { slot: "bonus", notes: [] },
  "healers-kit": { slot: "action", notes: [] },
  acid: { slot: "action", notes: ["replaces-attack"] },
  "alchemists-fire": { slot: "action", notes: ["replaces-attack"] },
  "holy-water": { slot: "action", notes: ["replaces-attack"] },
  oil: { slot: "action", notes: ["replaces-attack"] },
};

/** Spells that stay and add their die to later hits. */
const LASTING_EXTRA = ["divine-favor", "hex", "hunters-mark"];

const PROPERTY_NOTES: Record<string, string> = {
  thrown: "thrown",
  ammunition: "ammunition",
  loading: "loading",
  reach: "reach",
};

const SAVES: Record<string, Ability> = {
  Fuerza: "str",
  Destreza: "dex",
  Constitución: "con",
  Inteligencia: "int",
  Sabiduría: "wis",
  Carisma: "cha",
};

const round = (metres: number) => Math.floor(metres * 10) / 10;

export function turnHelp(data: CharacterData, rules: RulesData): TurnHelp {
  const sheet = deriveSheet(data, rules);
  const { choices } = data;
  const state = data.state ?? stateSchema.parse({});
  const inventory: ItemState[] =
    data.state?.inventory ?? startingInventory(data, rules).inventory;
  const feats = ownedFeats(data, rules);
  const effects = characterEffects(data, rules, sheet);
  const pb = sheet.proficiencyBonus;

  // ----- What state the character is in -------------------------------------------------
  const active = new Set(state.conditions);
  const hp = Math.max(0, sheet.hitPoints.total - state.damage);
  const status: TurnStatus =
    state.deathSaves.failures >= 3 || state.exhaustion >= 6
      ? "dead"
      : hp === 0
        ? state.deathSaves.successes >= 3
          ? "stable"
          : "down"
        : INCAPACITATING.some((id) => active.has(id))
          ? "incapacitated"
          : "ok";
  const out: TurnReason | undefined =
    status === "dead"
      ? "dead"
      : status === "down" || status === "stable"
        ? "unconscious"
        : undefined;
  /** Why no action, bonus action or reaction can be taken. */
  const blocked: TurnReason | undefined =
    out ?? (status === "incapacitated" ? "incapacitated" : undefined);

  // term/cansancio: 1,5 m less per level.
  const speed =
    out || STOPPING.some((id) => active.has(id))
      ? 0
      : Math.max(0, round(sheet.speed.total - 1.5 * state.exhaustion));

  const warnings: TurnWarning[] = [];
  const warn = (key: TurnWarning["key"], ids: string[]) => {
    const conditions = ids.filter((id) => active.has(id));
    if (conditions.length > 0) warnings.push({ key, conditions });
  };
  warn("attack-disadvantage", [
    "blinded",
    "frightened",
    "grappled",
    "poisoned",
    "prone",
    "restrained",
  ]);
  warn("attack-advantage", ["invisible"]);
  warn("check-disadvantage", ["frightened", "poisoned"]);
  warn("charmed", ["charmed"]);
  if (state.exhaustion > 0) {
    warnings.push({ key: "exhaustion", value: 2 * state.exhaustion });
  }
  const untrained = sheet.warnings.includes("armor-untrained");
  if (untrained) warnings.push({ key: "armor-untrained" });

  const help: TurnHelp = {
    status,
    speed,
    warnings,
    start: [],
    action: [],
    bonus: [],
    movement: [],
    reaction: [],
    onHit: [],
  };

  // ----- Shared pieces ------------------------------------------------------------------
  const roll = (
    check: RollCheck,
    purpose: TurnPurpose,
    name?: string,
  ): TurnRoll[] => {
    const made = rollFromSheet(data, rules, sheet, check);
    return made
      ? [
          {
            check,
            formula: made.formula,
            purpose,
            ...(name ? { name } : {}),
          },
        ]
      : [];
  };
  const effectRoll = (id: string): TurnRoll[] => {
    const effect = effects.get(id);
    if (!effect) return [];
    return roll(
      { kind: "effect", id },
      effect.kind === "damage" ? "damage" : effect.kind,
    );
  };
  const skillRoll = (id: string) => roll({ kind: "skill", id }, "check");

  const add = (list: TurnOption[], option: TurnOption, reason?: TurnReason) => {
    const why = blocked ?? option.unavailable ?? reason;
    list.push({ ...option, ...(why ? { unavailable: why } : {}) });
  };

  const uses = (id: string) => {
    const resource = sheet.resources.find((r) => r.id === id);
    if (!resource) return undefined;
    const left = Math.max(0, resource.max - (state.used[id] ?? 0));
    return { id, max: resource.max, left };
  };

  const featureText = (key: string) =>
    sheet.features.find((f) => f.key === key);
  /** A class feature, a species trait or an invocation, if the character has it. */
  const feature = (
    list: TurnOption[],
    key: string,
    extra: Partial<TurnOption> & { resource?: string } = {},
  ) => {
    const found = featureText(key);
    if (!found) return;
    const { resource, rolls = [], notes = [], ...rest } = extra;
    const id = key.replace(/^(class|species|feat|invocation)-/, "");
    const own = resource ? uses(resource) : undefined;
    const option: TurnOption = {
      id: `feature:${id}`,
      kind: "feature",
      name: found.name,
      ref: found.ref,
      text: found.text,
      rolls: [...effectRoll(`feature:${id}`), ...rolls],
      ...(own ? { cost: { resource: own } } : {}),
      notes,
      ...rest,
    };
    const reason = own && own.left === 0 ? "no-uses" : undefined;
    // What happens on its own, at the start of a turn, does not depend on being able to act.
    if (list === help.start) {
      list.push({ ...option, ...(reason ? { unavailable: reason } : {}) });
    } else add(list, option, reason);
  };

  // ----- Start of the turn --------------------------------------------------------------
  if (status === "down") {
    help.start.push({
      id: "basic:death-save",
      kind: "basic",
      key: "death-save",
      ref: "rule/llegar-a-0-puntos-de-golpe",
      rolls: roll({ kind: "deathSave" }, "check"),
      notes: [],
    });
  }
  if (status === "down" || status === "stable") {
    feature(help.start, "species-relentless-endurance", {
      resource: "relentless-endurance",
    });
  }

  // ----- Weapons ------------------------------------------------------------------------
  const lightCount = (attack: SheetAttack) =>
    attack.properties.includes("light")
      ? inventory
          .filter((i) => i.id === attack.id)
          .reduce((sum, i) => sum + i.quantity, 0)
      : 0;
  const lightTotal = sheet.attacks.reduce((sum, a) => sum + lightCount(a), 0);

  const weaponNotes = (attack: SheetAttack) => [
    ...attack.notes,
    ...attack.properties.flatMap((p) => PROPERTY_NOTES[p] ?? []),
    ...(attack.mastery ? [`mastery-${attack.mastery}`] : []),
  ];
  const weaponOption = (attack: SheetAttack): TurnOption => {
    const unarmed = attack.id === "unarmed";
    return {
      id: `weapon:${attack.id}`,
      kind: "weapon",
      ...(unarmed
        ? { key: "unarmed", ref: "term/ataque-sin-armas" }
        : { name: attack.name, ref: `equipment/${attack.id}` }),
      rolls: [
        ...roll({ kind: "attack", id: attack.id }, "attack"),
        ...roll({ kind: "damage", id: attack.id }, "damage"),
        ...(attack.versatile
          ? roll(
              { kind: "damage", id: attack.id, twoHanded: true },
              "two-handed",
            )
          : []),
      ],
      ...(attack.damage.type ? { damageType: attack.damage.type } : {}),
      ...(attack.propertiesText ? { range: attack.propertiesText } : {}),
      notes: weaponNotes(attack),
    };
  };
  for (const attack of sheet.attacks) add(help.action, weaponOption(attack));

  // rule/ligera and rule/mellar: one more attack with a different light weapon.
  if (lightTotal >= 2) {
    for (const attack of sheet.attacks) {
      const own = lightCount(attack);
      if (own === 0) continue;
      const nick = attack.mastery === "nick";
      add(nick ? help.action : help.bonus, {
        ...weaponOption(attack),
        id: `offhand:${attack.id}`,
        key: "offhand",
        rolls: [
          ...roll({ kind: "attack", id: attack.id }, "attack"),
          ...roll({ kind: "damage", id: attack.id, offhand: true }, "damage"),
        ],
        notes: [
          "light-extra",
          ...(nick ? ["nick"] : []),
          ...(own === 1 ? ["another-light-weapon"] : []),
          ...weaponNotes(attack),
        ],
      });
    }
  }

  // term/ataque-sin-armas: grapple and shove ask the target for a saving throw.
  const unarmed = sheet.attacks.find((a) => a.id === "unarmed");
  const martialArts =
    sheet.classId === "monk" && unarmed?.damage.dice !== undefined;
  const grip = martialArts
    ? Math.max(sheet.abilities.str.modifier, sheet.abilities.dex.modifier)
    : sheet.abilities.str.modifier;
  for (const key of ["grapple", "shove"]) {
    add(help.action, {
      id: `basic:${key}`,
      kind: "basic",
      key,
      ref: "term/ataque-sin-armas",
      rolls: [],
      save: { abilities: ["str", "dex"], dc: 8 + grip + pb },
      notes: [],
    });
  }

  // ----- Spells -------------------------------------------------------------------------
  const slotMax = sheet.spellcasting.slots;
  const slot = { max: slotMax, left: Math.max(0, slotMax - state.slotsUsed) };
  const spellOption = (spell: SheetSpell) => {
    // A wizard casts what is only in the book as a ritual, which takes ten minutes.
    if (spell.kind === "book") return;
    const found = entry(rules, "spell", spell.id) as Spell;
    const castingTime = found.castingTime.es;
    // A familiar of the chain pact is summoned with the magic action.
    const atWill = spell.kind === "at-will";
    const list = castingTime.startsWith("Acción adicional")
      ? help.bonus
      : castingTime.startsWith("Reacción")
        ? help.reaction
        : help.action;
    const slow = !atWill && /^1 (minuto|hora)/.test(castingTime);
    const trigger = /^(?:Acción adicional|Reacción), (.+)$/.exec(
      castingTime,
    )?.[1];

    const text = found.text.es;
    const values = sheet.spellcasting.byAbility[spell.ability];
    const save =
      /salvación de (Fuerza|Destreza|Constitución|Inteligencia|Sabiduría|Carisma)/.exec(
        text,
      )?.[1];

    const needsSlot = spell.level > 0 && !atWill;
    const own = spell.resource ? uses(spell.resource) : undefined;
    const canPay =
      !needsSlot || (own !== undefined && own.left > 0) || slot.left > 0;
    const reason: TurnReason | undefined = untrained
      ? "armor-untrained"
      : slow
        ? "takes-too-long"
        : canPay
          ? undefined
          : slot.max === 0
            ? "no-uses"
            : "no-slots";

    // The flame appears with a bonus action and is thrown later with the magic action.
    const thrownLater = spell.id === "produce-flame";
    const rolls = [
      ...(/ataque de conjuro/.test(text)
        ? roll({ kind: "spellAttack", id: spell.ability }, "attack")
        : []),
      ...(SPELL_DICE[spell.id] ?? []).flatMap((_, i) =>
        effectRoll(spellEffectId(spell.id, i)),
      ),
    ];
    if (thrownLater) {
      add(
        help.action,
        {
          id: `spell:${spell.id}:throw`,
          kind: "spell",
          name: spell.name,
          ref: `spell/${spell.id}`,
          text,
          rolls,
          notes: ["cantrip", "after-casting"],
        },
        untrained ? "armor-untrained" : undefined,
      );
    }
    if (LASTING_EXTRA.includes(spell.id)) {
      // Rolling it needs no action, only the spell already running.
      add(help.onHit, {
        id: `spell:${spell.id}:hit`,
        kind: "spell",
        name: spell.name,
        ref: `spell/${spell.id}`,
        text,
        rolls,
        notes: ["while-active"],
      });
    }

    add(
      list,
      {
        id: `spell:${spell.id}`,
        kind: "spell",
        name: spell.name,
        ref: `spell/${spell.id}`,
        text,
        rolls: thrownLater || LASTING_EXTRA.includes(spell.id) ? [] : rolls,
        ...(save && values
          ? { save: { abilities: [SAVES[save]!], dc: values.saveDc.total } }
          : {}),
        range: found.range.es,
        ...(trigger ? { trigger } : {}),
        ...(needsSlot
          ? {
              cost: {
                ...(own ? { resource: own } : {}),
                ...(slot.max > 0 ? { slot } : {}),
              },
            }
          : {}),
        notes: [
          ...(spell.level === 0 ? ["cantrip"] : []),
          ...(found.concentration ? ["concentration"] : []),
          // «Hechicería innata» touches only the spells of the sorcerer.
          ...(spell.from.ref === "class/sorcerer" ? ["innate-sorcery"] : []),
        ],
      },
      reason,
    );
  };
  for (const spell of sheet.spellcasting.spells) spellOption(spell);

  // ----- Class features -----------------------------------------------------------------
  const heavy = inventory.some((item) => {
    const armor = entry(rules, "equipment", item.id);
    return (
      item.equipped && armor?.kind === "armor" && armor.category === "heavy"
    );
  });
  feature(help.bonus, "class-rage", {
    resource: "rage",
    notes: ["rage-lasts"],
    ...(heavy ? { unavailable: "heavy-armor" as const } : {}),
  });
  feature(help.bonus, "class-bardic-inspiration", {
    resource: "bardic-inspiration",
  });
  feature(help.bonus, "class-second-wind", { resource: "second-wind" });
  feature(help.bonus, "class-lay-on-hands", { resource: "lay-on-hands" });
  feature(help.bonus, "class-innate-sorcery", { resource: "innate-sorcery" });
  if (sheet.classId === "monk" && unarmed) {
    feature(help.bonus, "class-martial-arts", {
      rolls: martialArts
        ? [
            ...roll({ kind: "attack", id: "unarmed" }, "attack"),
            ...roll({ kind: "damage", id: "unarmed" }, "damage"),
          ]
        : [],
      ...(martialArts ? {} : { unavailable: "armored" as const }),
    });
  }
  feature(help.onHit, "class-sneak-attack", { notes: ["once-per-turn"] });
  feature(help.bonus, "invocation-pacto-del-filo");
  feature(help.action, "invocation-pacto-de-la-cadena", {
    notes: ["replaces-attack"],
  });

  // ----- Species and feats --------------------------------------------------------------
  feature(help.action, "species-breath-weapon", {
    resource: "breath-weapon",
    notes: ["replaces-attack"],
    save: { abilities: ["dex"], dc: 8 + sheet.abilities.con.modifier + pb },
  });
  feature(help.bonus, "species-stonecunning", { resource: "stonecunning" });
  feature(help.bonus, "species-adrenaline-rush", {
    resource: "adrenaline-rush",
    notes: ["temp-hp-proficiency"],
  });
  const lineage = choices.species.lineage;
  if (choices.speciesId === "goliath" && lineage) {
    const list =
      lineage === "clouds-jaunt"
        ? help.bonus
        : lineage === "stones-endurance" || lineage === "storms-thunder"
          ? help.reaction
          : help.onHit;
    feature(list, `species-${lineage}`, { resource: "giant-ancestry" });
  }
  if (lineage === "rock-gnome") {
    feature(help.bonus, "species-rock-gnome");
  }
  if (hasFeat(feats, "savage-attacker")) {
    feature(help.onHit, "feat-savage-attacker", { notes: ["once-per-turn"] });
  }

  // ----- Objects ------------------------------------------------------------------------
  for (const [id, { slot: where, notes }] of Object.entries(ITEMS)) {
    const quantity = inventory
      .filter((i) => i.id === id)
      .reduce((sum, i) => sum + i.quantity, 0);
    const item = entry(rules, "equipment", id);
    if (quantity === 0 || !item) continue;
    add(help[where], {
      id: `item:${id}`,
      kind: "item",
      name: item.name.es,
      ref: `equipment/${id}`,
      ...(item.text ? { text: item.text.es } : {}),
      rolls: effectRoll(`item:${id}`),
      cost: { quantity },
      notes,
    });
  }

  // ----- Actions everybody has ----------------------------------------------------------
  for (const { key, ref, skills = [] } of BASIC) {
    add(
      help.action,
      {
        id: `basic:${key}`,
        kind: "basic",
        key,
        ref,
        rolls: skills.flatMap(skillRoll),
        notes:
          key === "hide" && sheet.warnings.includes("stealth-disadvantage")
            ? ["stealth-disadvantage"]
            : [],
      },
      // term/esquivar: lost with a speed of 0.
      key === "dodge" && speed === 0 ? "speed-zero" : undefined,
    );
  }

  // term/ataques-de-oportunidad: any melee weapon or an unarmed strike.
  add(help.reaction, {
    id: "basic:opportunity-attack",
    kind: "basic",
    key: "opportunity-attack",
    ref: "term/ataques-de-oportunidad",
    rolls: sheet.attacks
      .filter((a) => !a.ranged)
      .flatMap((a) => [
        ...roll({ kind: "attack", id: a.id }, "attack", a.name),
        ...roll({ kind: "damage", id: a.id }, "damage", a.name),
      ]),
    notes: [],
  });

  // ----- Movement -----------------------------------------------------------------------
  const still: TurnReason | undefined =
    out ?? (speed === 0 ? "speed-zero" : undefined);
  const move = (
    key: string,
    ref: string,
    distance: number,
    notes: string[] = [],
  ) =>
    help.movement.push({
      id: `basic:${key}`,
      kind: "basic",
      key,
      ref,
      rolls: [],
      distance,
      notes,
      ...(still ? { unavailable: still } : {}),
    });
  const prone = active.has("prone");
  if (prone) {
    // term/derribado: standing up costs half the speed.
    move("stand-up", "condition/prone", round(speed / 2));
    move("crawl", "term/arrastrarse", round(speed / 2));
  } else {
    move(
      "move",
      "rule/movimiento-y-posicion",
      speed,
      choices.speciesId === "halfling" ? ["halfling-nimbleness"] : [],
    );
  }

  return help;
}
