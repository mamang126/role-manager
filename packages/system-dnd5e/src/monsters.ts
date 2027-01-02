import { idSchema } from "@role-manager/game-system";
import { z } from "zod";
import { abilitySchema } from "./schemas";

/*
 * The stat blocks of the SRD («Monstruos de la A a la Z» and «Animales»), imported by
 * `scripts/monsters.ts`. Not part of the manual catalog: during a game only the game master
 * sees them (F5-2).
 */

const text = z.string().min(1);

/** One thing that can be rolled: «2d6+5», of one or more damage types. */
export const monsterDamageSchema = z.strictObject({
  /** Dice and flat modifier for the formula parser (`2d6+5`), or a flat number (`1`). */
  formula: z.string().regex(/^(\d+d\d+|\d+)([+-](\d+d\d+|\d+))*$/),
  /** Damage types as the PDF writes them, in order. */
  types: z.array(text).min(1),
  /** The average the PDF prints before the dice. */
  average: z.number().int().nonnegative(),
  /** An extra that only counts when the attack roll had advantage. */
  ifAdvantage: z.literal(true).optional(),
});
export type MonsterDamage = z.infer<typeof monsterDamageSchema>;

/** A trait or an action: its name and its text, with what can be rolled out of it. */
export const monsterEntrySchema = z.strictObject({
  name: text,
  text,
  /** Bonus of the attack roll, if this is an attack. */
  attack: z.number().int().optional(),
  /** The saving throw it asks for, if it does. */
  save: z
    .strictObject({ ability: abilitySchema, dc: z.number().int().positive() })
    .optional(),
  damage: z.array(monsterDamageSchema).optional(),
});
export type MonsterEntry = z.infer<typeof monsterEntrySchema>;

const abilityScoreSchema = z.strictObject({
  score: z.number().int().positive(),
  modifier: z.number().int(),
  save: z.number().int(),
});

export const monsterSchema = z.strictObject({
  /** Spanish name without accents, in kebab case (as D-54 does for terms). */
  id: idSchema,
  name: z.strictObject({ es: text }),
  page: z.number().int().positive(),
  /** Size, creature type and alignment, as one line of the PDF. */
  kind: text,
  armorClass: z.number().int().positive(),
  initiative: z.strictObject({
    bonus: z.number().int(),
    score: z.number().int(),
  }),
  hitPoints: z.strictObject({
    average: z.number().int().positive(),
    formula: text,
  }),
  speed: text,
  abilities: z.strictObject({
    str: abilityScoreSchema,
    dex: abilityScoreSchema,
    con: abilityScoreSchema,
    int: abilityScoreSchema,
    wis: abilityScoreSchema,
    cha: abilityScoreSchema,
  }),
  skills: text.optional(),
  vulnerabilities: text.optional(),
  resistances: text.optional(),
  immunities: text.optional(),
  gear: text.optional(),
  senses: text,
  languages: text,
  /** Challenge rating: «0», «1/8», «10». */
  challenge: z.string().regex(/^(\d+|1\/[248])$/),
  /** What the PDF prints after it: experience points and proficiency bonus. */
  challengeDetail: text,
  traits: z.array(monsterEntrySchema),
  actions: z.array(monsterEntrySchema),
  bonusActions: z.array(monsterEntrySchema),
  reactions: z.array(monsterEntrySchema),
  legendary: z
    .strictObject({ intro: text, actions: z.array(monsterEntrySchema).min(1) })
    .optional(),
});
export type Monster = z.infer<typeof monsterSchema>;

/**
 * How many squares of side a creature takes on the map, from the size its stat block starts
 * with («Bestia Grande», «Enjambre Mediano de bestias Diminutas»). Tiny ones take one.
 */
export function monsterSquares(monster: Pick<Monster, "kind">): number {
  const size = /Diminut|Pequeñ|Median|Grande|Enorme|Gargantuesc/.exec(
    monster.kind,
  )?.[0];
  if (size === "Grande") return 2;
  if (size === "Enorme") return 3;
  return size === "Gargantuesc" ? 4 : 1;
}
