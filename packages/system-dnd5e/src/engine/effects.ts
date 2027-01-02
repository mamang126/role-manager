import type { Part } from "@role-manager/game-system";
import type { CharacterData } from "../character";
import type { RulesData } from "./context";
import type { Sheet } from "./sheet";

/*
 * Dice that are neither an attack nor a check: what a spell, a feature or an object deals or
 * heals. The manual writes them inside its prose, so they are listed here by hand; the tests
 * check that every one of them appears in the text of its entry.
 */

export type EffectKind =
  | "damage"
  | "healing"
  | "temp-hp"
  /** Added to another roll: it is doubled by a critical hit, like any damage. */
  | "extra"
  | "reduce";

export interface Effect {
  /** `spell:fire-bolt`, `feature:second-wind`, `item:potion-of-healing`. */
  id: string;
  name: string;
  kind: EffectKind;
  dice: string;
  bonus: Part[];
}

export interface SpellDice {
  dice: string;
  kind: EffectKind;
  /** Flat number the spell adds. */
  flat?: number;
  /** Adds the modifier of the spellcasting ability. */
  modifier?: boolean;
}

const damage = (dice: string): SpellDice => ({ dice, kind: "damage" });
const extra = (dice: string): SpellDice => ({ dice, kind: "extra" });

/** Spells of levels 0 and 1. A spell with two rolls lists them in the order of its text. */
export const SPELL_DICE: Record<string, readonly SpellDice[]> = {
  "acid-splash": [damage("1d6")],
  "burning-hands": [damage("3d6")],
  "chill-touch": [damage("1d10")],
  "chromatic-orb": [damage("3d8")],
  "cure-wounds": [{ dice: "2d8", kind: "healing", modifier: true }],
  "dissonant-whispers": [damage("3d6")],
  "divine-favor": [extra("1d4")],
  "divine-smite": [extra("2d8")],
  "eldritch-blast": [damage("1d10")],
  "ensnaring-strike": [damage("1d6")],
  "false-life": [{ dice: "2d4", kind: "temp-hp", flat: 4 }],
  "fire-bolt": [damage("1d10")],
  "guiding-bolt": [damage("4d6")],
  "healing-word": [{ dice: "2d4", kind: "healing", modifier: true }],
  "hellish-rebuke": [damage("2d10")],
  hex: [extra("1d6")],
  "hunters-mark": [extra("1d6")],
  "ice-knife": [damage("1d10"), damage("2d6")],
  "inflict-wounds": [damage("2d10")],
  // Each dart.
  "magic-missile": [{ dice: "1d4", kind: "damage", flat: 1 }],
  "poison-spray": [damage("1d12")],
  "produce-flame": [damage("1d8")],
  "ray-of-frost": [damage("1d8")],
  "ray-of-sickness": [damage("2d8")],
  "sacred-flame": [damage("1d8")],
  "searing-smite": [extra("1d6")],
  "shocking-grasp": [damage("1d8")],
  "sorcerous-burst": [damage("1d8")],
  "starry-wisp": [damage("1d8")],
  thunderwave: [damage("2d8")],
  "vicious-mockery": [damage("1d6")],
};

/** Id of the `index`-th roll of a spell. */
export const spellEffectId = (spellId: string, index: number) =>
  index === 0 ? `spell:${spellId}` : `spell:${spellId}:${index + 1}`;

const flat = (value: number): Part => ({ value, source: "base" });

/** Every effect this character can roll, by id. */
export function characterEffects(
  data: CharacterData,
  rules: RulesData,
  sheet: Sheet,
): Map<string, Effect> {
  const effects = new Map<string, Effect>();
  const add = (effect: Effect) => effects.set(effect.id, effect);
  const { choices } = data;

  for (const spell of sheet.spellcasting.spells) {
    SPELL_DICE[spell.id]?.forEach((roll, index) => {
      const bonus: Part[] = [];
      if (roll.flat) bonus.push(flat(roll.flat));
      if (roll.modifier) {
        bonus.push({
          value: sheet.abilities[spell.ability].modifier,
          source: `ability:${spell.ability}`,
        });
      }
      add({
        id: spellEffectId(spell.id, index),
        name: spell.name,
        kind: roll.kind,
        dice: roll.dice,
        bonus,
      });
    });
  }

  const nameOf = (key: string) =>
    sheet.features.find((f) => f.key === key)?.name ?? "";
  const feature = (
    id: string,
    key: string,
    effect: Omit<Effect, "id" | "name" | "bonus"> & { bonus?: Part[] },
  ) => {
    const { bonus = [], ...rest } = effect;
    add({ id: `feature:${id}`, name: nameOf(key), bonus, ...rest });
  };

  // class/fighter «Tomar aliento»: 1d10 plus the fighter level.
  if (sheet.classId === "fighter") {
    feature("second-wind", "class-second-wind", {
      kind: "healing",
      dice: "1d10",
      bonus: [flat(sheet.level)],
    });
  }
  if (sheet.classId === "rogue") {
    feature("sneak-attack", "class-sneak-attack", {
      kind: "extra",
      dice: "1d6",
    });
  }
  if (choices.speciesId === "dragonborn") {
    feature("breath-weapon", "species-breath-weapon", {
      kind: "damage",
      dice: "1d10",
    });
  }
  if (choices.speciesId === "goliath") {
    const lineage = choices.species.lineage;
    const key = `species-${lineage}`;
    if (lineage === "stones-endurance") {
      feature(lineage, key, {
        kind: "reduce",
        dice: "1d12",
        bonus: [{ value: sheet.abilities.con.modifier, source: "ability:con" }],
      });
    }
    if (lineage === "storms-thunder") {
      feature(lineage, key, {
        kind: "damage",
        dice: "1d8",
      });
    }
    if (lineage === "fires-burn") {
      feature(lineage, key, {
        kind: "extra",
        dice: "1d10",
      });
    }
    if (lineage === "frosts-chill") {
      feature(lineage, key, {
        kind: "extra",
        dice: "1d6",
      });
    }
  }

  // equipment/potion-of-healing.
  const potion = rules.get("equipment", "potion-of-healing");
  if (potion) {
    add({
      id: "item:potion-of-healing",
      name: potion.name.es,
      kind: "healing",
      dice: "2d4",
      bonus: [flat(2)],
    });
  }
  return effects;
}
