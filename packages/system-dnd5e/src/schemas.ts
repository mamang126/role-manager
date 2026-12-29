import {
  entryBaseSchema,
  idSchema,
  localizedSchema,
} from "@role-manager/game-system";
import { z } from "zod";

/*
 * Content schemas of the D&D 5e manual (SRD 5.2.1). Phase 2 fixes the shape that every
 * importer task fills in; a field that the source does not give is optional, never invented.
 * Prose is plain text with blank lines between paragraphs; the interface never renders HTML.
 */

export const abilitySchema = z.enum(["str", "dex", "con", "int", "wis", "cha"]);
export type Ability = z.infer<typeof abilitySchema>;

const text = localizedSchema;

/** A named block inside an entry: a class feature, a species trait. */
const featureSchema = z.object({
  id: idSchema,
  name: localizedSchema,
  text,
});

export const conditionSchema = entryBaseSchema.extend({
  type: z.literal("condition"),
  text,
});

/** A general rule or section of the rules chapters. */
export const ruleSchema = entryBaseSchema.extend({
  type: z.literal("rule"),
  /** Chapter it belongs to, for the navigation by categories. */
  category: idSchema,
  text,
});

/** An entry of the rules glossary. */
export const termSchema = entryBaseSchema.extend({
  type: z.literal("term"),
  text,
});

export const speciesSchema = entryBaseSchema.extend({
  type: z.literal("species"),
  creatureType: localizedSchema,
  /** As the source writes it: «Mediano (entre 1,5 y 2,1 m de altura)». */
  size: localizedSchema,
  speed: localizedSchema,
  text: text.optional(),
  traits: z.array(featureSchema),
});

export const backgroundSchema = entryBaseSchema.extend({
  type: z.literal("background"),
  abilityScores: z.array(abilitySchema).min(1),
  /** Reference to the origin feat the background grants. */
  feat: z.string().regex(/^feat\/[a-z0-9-]+$/),
  /** What the source adds to the feat, such as the spell list: «(clérigo)». */
  featNote: localizedSchema.optional(),
  skills: z.array(idSchema),
  tool: localizedSchema.optional(),
  equipment: z.array(z.object({ option: z.string().min(1), text })).default([]),
  text: text.optional(),
});

export const featSchema = entryBaseSchema.extend({
  type: z.literal("feat"),
  category: idSchema,
  prerequisite: localizedSchema.optional(),
  text,
});

export const classSchema = entryBaseSchema.extend({
  type: z.literal("class"),
  hitDie: z.number().int().positive(),
  primaryAbilities: z.array(abilitySchema).min(1),
  /** As the source writes it («Fuerza o Destreza»), because «y» and «o» differ. */
  primaryAbilityText: localizedSchema,
  savingThrows: z.array(abilitySchema).length(2),
  skillChoices: z.object({
    count: z.number().int().nonnegative(),
    /** Skill IDs to choose from; empty means any skill. */
    from: z.array(idSchema),
  }),
  weaponProficiencies: z.array(idSchema),
  weaponText: localizedSchema,
  armorTraining: z.array(idSchema),
  armorText: localizedSchema,
  toolText: localizedSchema.optional(),
  startingEquipment: z.array(z.object({ option: z.string().min(1), text })),
  /** Level 1 features in detail. Higher levels arrive in phase 6. */
  features: z.array(
    featureSchema.extend({ level: z.number().int().min(1).max(20) }),
  ),
  text: text.optional(),
});

export const coinSchema = z.enum(["cp", "sp", "ep", "gp", "pp"]);

const cost = z.object({ amount: z.number().nonnegative(), coin: coinSchema });
const equipmentBase = entryBaseSchema.extend({
  type: z.literal("equipment"),
  cost: cost.optional(),
  /** Weight in kilograms, as the Spanish SRD gives it. */
  weightKg: z.number().nonnegative().optional(),
  /** Price or weight the source gives as words («variable») instead of a number. */
  costText: localizedSchema.optional(),
  weightText: localizedSchema.optional(),
  text: text.optional(),
});

export const equipmentSchema = z.discriminatedUnion("kind", [
  equipmentBase.extend({
    kind: z.literal("weapon"),
    category: z.enum(["simple", "martial"]),
    melee: z.boolean(),
    damage: z.object({ dice: z.string().min(1), type: idSchema }),
    properties: z.array(idSchema),
    /** The column «Propiedades» as printed: it carries ranges and the versatile damage. */
    propertiesText: localizedSchema.optional(),
    mastery: idSchema.optional(),
  }),
  equipmentBase.extend({
    kind: z.literal("armor"),
    category: z.enum(["light", "medium", "heavy", "shield"]),
    armorClass: z.string().min(1),
    strength: z.number().int().nonnegative().optional(),
    stealthDisadvantage: z.boolean(),
  }),
  equipmentBase.extend({ kind: z.literal("tool") }),
  equipmentBase.extend({ kind: z.literal("gear") }),
]);

export const spellSchema = entryBaseSchema.extend({
  type: z.literal("spell"),
  level: z.number().int().min(0).max(9),
  school: idSchema,
  /** Class IDs that can learn it. */
  classes: z.array(idSchema),
  castingTime: localizedSchema,
  range: localizedSchema,
  components: z.object({
    verbal: z.boolean(),
    somatic: z.boolean(),
    material: localizedSchema.optional(),
  }),
  duration: localizedSchema,
  concentration: z.boolean(),
  ritual: z.boolean(),
  text,
  higherLevels: text.optional(),
});

export const entrySchema = z.union([
  conditionSchema,
  ruleSchema,
  termSchema,
  speciesSchema,
  backgroundSchema,
  featSchema,
  classSchema,
  equipmentSchema,
  spellSchema,
]);

export type Condition = z.infer<typeof conditionSchema>;
export type Rule = z.infer<typeof ruleSchema>;
export type Term = z.infer<typeof termSchema>;
export type Species = z.infer<typeof speciesSchema>;
export type Background = z.infer<typeof backgroundSchema>;
export type Feat = z.infer<typeof featSchema>;
export type ClassEntry = z.infer<typeof classSchema>;
export type Equipment = z.infer<typeof equipmentSchema>;
export type Spell = z.infer<typeof spellSchema>;
export type Entry = z.infer<typeof entrySchema>;
export type EntryType = Entry["type"];
