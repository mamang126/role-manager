import { idSchema, localizedSchema } from "@role-manager/game-system";
import { z } from "zod";
import { abilitySchema, coinSchema } from "./schemas";

/*
 * Data the character rules need that is not an entry of the manual: the level 1 row of each
 * class table, the tables of «Creación de personajes», the options of the species and the
 * starting equipment as data. `scripts/creation.ts` generates `content/es/creation.json`
 * from the PDF; nobody writes it by hand.
 */

const count = z.number().int().nonnegative();
const ids = z.array(idSchema);

export const itemSchema = z.union([
  z.object({
    id: idSchema,
    quantity: z.number().int().positive(),
    /** What the source adds: «orbe», «flechas», «10 hojas». */
    note: localizedSchema.optional(),
  }),
  /** The player picks the variant: an instrument, a gaming set or an artisan's tool. */
  z.object({
    choice: z.enum(["instrument", "gaming-set", "artisan-or-instrument"]),
    quantity: z.number().int().positive(),
  }),
]);

export const equipmentOptionSchema = z.object({
  option: z.string().min(1),
  items: z.array(itemSchema),
  coins: z.partialRecord(coinSchema, count),
});

export const classDataSchema = z.object({
  /** Level 1 hit points before the Constitution modifier. */
  hitPoints: z.number().int().positive(),
  cantrips: count,
  preparedSpells: count,
  spellSlots: count,
  /** Spells a wizard writes in the spellbook at level 1. */
  spellbook: count,
  spellAbility: abilitySchema.optional(),
  weaponMastery: count,
  rages: count,
  rageDamage: count,
  bardicDie: z.string().optional(),
  invocations: count,
  secondWind: count,
  favoredEnemy: count,
  sneakAttack: z.string().optional(),
  martialArts: z.string().optional(),
  /** Spells the class text recommends («Se recomiendan …»). */
  recommendedCantrips: ids,
  recommendedSpells: ids,
  /** Scores of the table «Conjunto estándar por clase». */
  standardArray: z.record(abilitySchema, z.number().int()),
  /** Columns of the table «Resumen de las clases». */
  likes: localizedSchema,
  complexity: z.enum(["low", "medium", "high"]),
  equipment: z.array(equipmentOptionSchema),
});

export const lineageSchema = z.object({
  id: idSchema,
  name: localizedSchema,
  /** The level 1 benefit, as the source writes it. */
  text: localizedSchema,
  cantrips: ids,
  spells: ids,
  speed: localizedSchema.optional(),
  darkvision: localizedSchema.optional(),
  /** Spanish name of the damage type the lineage resists. */
  resistance: localizedSchema.optional(),
});

export const creationDataSchema = z.object({
  proficiencyBonus: z.number().int(),
  standardScores: z.array(z.number().int()).length(6),
  pointBuy: z.object({
    points: z.number().int(),
    costs: z.record(z.string(), count),
  }),
  modifiers: z.array(
    z.object({ from: z.number(), to: z.number(), modifier: z.number() }),
  ),
  /** Ability of each skill, from the table «Habilidades». */
  skills: z.record(idSchema, abilitySchema),
  /** Column «Ejemplos de usos» of the same table. */
  skillUses: z.record(idSchema, localizedSchema),
  classes: z.record(idSchema, classDataSchema),
  backgrounds: z.record(
    idSchema,
    z.object({ equipment: z.array(equipmentOptionSchema) }),
  ),
  /** Background the text suggests for each primary ability. */
  backgroundByAbility: z.record(abilitySchema, idSchema),
  species: z.record(
    idSchema,
    z.object({
      speed: z.number(),
      sizes: z.array(z.enum(["small", "medium"])).min(1),
      lineages: z.array(lineageSchema),
    }),
  ),
  languages: z.object({
    standard: z.array(z.object({ id: idSchema, name: localizedSchema })),
    rare: z.array(z.object({ id: idSchema, name: localizedSchema })),
  }),
  alignments: z.array(
    z.object({
      id: idSchema,
      name: localizedSchema,
      abbreviation: z.string(),
      text: localizedSchema,
    }),
  ),
  tools: z.object({
    instruments: z.array(z.object({ id: idSchema, name: localizedSchema })),
    gamingSets: z.array(z.object({ id: idSchema, name: localizedSchema })),
    artisan: ids,
  }),
  recommendations: z.object({
    fightingStyle: idSchema,
    expertise: ids,
    humanFeat: idSchema,
  }),
});

export type CreationData = z.infer<typeof creationDataSchema>;
export type ClassData = z.infer<typeof classDataSchema>;
export type Lineage = z.infer<typeof lineageSchema>;
export type EquipmentOption = z.infer<typeof equipmentOptionSchema>;
export type ItemGrant = z.infer<typeof itemSchema>;
