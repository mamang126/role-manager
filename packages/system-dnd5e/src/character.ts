import { idSchema, type CharacterModel } from "@role-manager/game-system";
import { z } from "zod";
import { abilitySchema, coinSchema } from "./schemas";

/*
 * A level 1 character as it is stored: the player's choices, the state of the game and the
 * free texts. Nothing that can be computed from them is kept here.
 */

export const SCHEMA_VERSION = 2;

// «constructor» is the one kebab-case name every object already has: a lookup would find it.
const id = idSchema.refine((value) => value !== "constructor", "reserved id");

/** Lines the inventory holds. */
export const MAX_INVENTORY = 200;
const idList = z.array(id).max(40).default([]);

/** What a feat asks to choose. Which fields apply depends on the feat. */
export const featChoiceSchema = z.strictObject({
  /** Magic Initiate: the spell list. */
  list: z.enum(["cleric", "druid", "wizard"]).optional(),
  ability: z.enum(["int", "wis", "cha"]).optional(),
  cantrips: idList,
  spell: id.optional(),
  /** Skilled: three skills or tools. */
  proficiencies: idList,
});
export type FeatChoice = z.infer<typeof featChoiceSchema>;

export const choicesSchema = z.strictObject({
  classId: id.optional(),
  backgroundId: id.optional(),
  speciesId: id.optional(),
  species: z
    .strictObject({
      lineage: id.optional(),
      size: z.enum(["small", "medium"]).optional(),
      /** Spellcasting ability of the lineage's spells. */
      ability: z.enum(["int", "wis", "cha"]).optional(),
      /** Elf (keen senses) or human (skillful). */
      skill: id.optional(),
      /** Human (versatile). */
      originFeat: id.optional(),
      originFeatChoice: featChoiceSchema.optional(),
    })
    .prefault({}),
  abilities: z
    .strictObject({
      method: z.enum(["standard", "pointBuy", "roll"]).optional(),
      /** Scores before the background increases. */
      base: z.partialRecord(abilitySchema, z.number().int().min(3).max(18)),
      /** Increases of the background: +2 and +1, or +1 three times. */
      bonus: z.partialRecord(abilitySchema, z.number().int().min(1).max(2)),
      /** The six results of 4d6, rolled by the server; the client cannot set them. */
      rolled: z.array(z.number().int().min(3).max(18)).length(6).optional(),
    })
    .prefault({ base: {}, bonus: {} }),
  backgroundFeat: featChoiceSchema.optional(),
  /** Tool of a background that lets you choose («un tipo de juego»). */
  backgroundTool: id.optional(),
  classSkills: idList,
  /** Instruments or artisan's tools the class lets you choose. */
  classTools: idList,
  expertise: idList,
  /** Besides Common. */
  languages: idList,
  /** The extra language of the thieves' cant. */
  extraLanguage: id.optional(),
  /** Divine order or primal order. */
  order: z
    .enum(["protector", "thaumaturge", "guardian", "naturalist"])
    .optional(),
  fightingStyle: id.optional(),
  /** Weapons whose mastery property the character can use. */
  weaponMastery: idList,
  invocation: id.optional(),
  /** Pact of the tome: three cantrips and two rituals. */
  tome: z.strictObject({ cantrips: idList, rituals: idList }).optional(),
  cantrips: idList,
  /** Prepared spells of level 1. */
  spells: idList,
  /** Wizard: spells written in the book. */
  spellbook: idList,
  classEquipment: z.string().max(2).optional(),
  backgroundEquipment: z.string().max(2).optional(),
  alignment: id.optional(),
});
export type Choices = z.infer<typeof choicesSchema>;

export const itemStateSchema = z.strictObject({
  /** Unique inside the character, to edit one line of the inventory. */
  key: z.string().min(1).max(40),
  /** Equipment ID; absent for an item written by hand. */
  id: id.optional(),
  name: z.string().max(80).optional(),
  quantity: z.number().int().min(0).max(9999),
  equipped: z.boolean().default(false),
});
export type ItemState = z.infer<typeof itemStateSchema>;

const counter = z.number().int().min(0).max(999);

export const stateSchema = z.strictObject({
  /** Hit points lost. Current hit points are the maximum minus this. */
  damage: counter.default(0),
  tempHp: counter.default(0),
  slotsUsed: counter.default(0),
  /** Uses spent of each limited resource (rage, second wind…). */
  used: z.record(z.string().max(60), counter).default({}),
  hitDiceUsed: counter.default(0),
  deathSaves: z
    .strictObject({ successes: counter.max(3), failures: counter.max(3) })
    .default({ successes: 0, failures: 0 }),
  conditions: z.array(id).max(30).default([]),
  exhaustion: z.number().int().min(0).max(6).default(0),
  inspiration: z.boolean().default(false),
  inventory: z.array(itemStateSchema).max(MAX_INVENTORY).default([]),
  coins: z.partialRecord(coinSchema, z.number().int().min(0)).default({}),
});
export type CharacterState = z.infer<typeof stateSchema>;

/** Portraits bundled with the application (uploading arrives in phase 4). */
export const PORTRAITS = [
  "sword",
  "shield",
  "bow",
  "staff",
  "lute",
  "leaf",
  "flame",
  "moon",
  "sun",
  "skull",
  "star",
  "paw",
] as const;

export const characterSchema = z.strictObject({
  name: z.string().trim().max(60).default(""),
  portrait: z.enum(PORTRAITS).default("sword"),
  notes: z.string().max(2000).default(""),
  /** Step of the assistant where the draft was left. */
  step: z.string().max(30).optional(),
  choices: choicesSchema.prefault({}),
  /** Present once the character is finished. */
  state: stateSchema.optional(),
});
export type CharacterData = z.infer<typeof characterSchema>;

export function emptyCharacter(): CharacterData {
  return characterSchema.parse({});
}

/**
 * Migrations from version N to N+1, keyed by N. Version 1 kept the hit points left in a
 * top level `hp` and had no state of the game.
 */
const MIGRATIONS: Record<number, (data: Record<string, unknown>) => unknown> = {
  1: ({ hp, ...data }) => ({
    ...data,
    ...(typeof hp === "object" && hp !== null
      ? { state: { damage: (hp as { lost?: number }).lost ?? 0 } }
      : {}),
  }),
};

export const characterModel: CharacterModel<CharacterData> = {
  systemId: "dnd5e",
  schemaVersion: SCHEMA_VERSION,
  read(data, version) {
    if (!Number.isInteger(version) || version < 1 || version > SCHEMA_VERSION) {
      throw new Error(`Unknown character schema version ${version}`);
    }
    let current = data as Record<string, unknown>;
    for (let v = version; v < SCHEMA_VERSION; v++) {
      current = MIGRATIONS[v]?.(current) as Record<string, unknown>;
    }
    return characterSchema.parse(current);
  },
};
