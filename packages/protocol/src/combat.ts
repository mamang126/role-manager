import { z } from "zod";

/*
 * Combat (F5-3): what is stored, what the game master may ask for and what each audience
 * gets back. Requests go over HTTP; the live channel only says that something changed.
 */

export const COMBAT_LIMITS = {
  combatants: 60,
  /** Creatures of one kind added at once. */
  group: 20,
  name: 60,
} as const;

const id = z.string().min(1).max(100);
const amount = z.number().int().min(1).max(999);
const initiative = z.number().int().min(-20).max(99);

export const combatantSchema = z.strictObject({
  id,
  kind: z.enum(["character", "monster"]),
  /** For a character: its sheet, which keeps its name and hit points. */
  characterId: id.optional(),
  /** For a monster: its stat block, and the name it goes by here. */
  monsterId: id.optional(),
  name: z.string().min(1).max(COMBAT_LIMITS.name).optional(),
  /** Which of the monsters of that name it is. Given when the table first sees it. */
  number: z.number().int().positive().nullable(),
  hidden: z.boolean(),
  initiative: initiative.nullable(),
  initiativeBonus: z.number().int(),
  /** Surprised creatures roll initiative with disadvantage (regla «Sorpresa»). */
  surprised: z.boolean(),
  /** Monsters only: a character's hit points are in its sheet. */
  hitPoints: z
    .strictObject({
      max: z.number().int().positive(),
      damage: z.number().int().min(0),
      temp: z.number().int().min(0),
    })
    .optional(),
  /** Monsters only, by condition id. */
  conditions: z.array(id).max(30),
  /**
   * Monsters only (D-93): the scene where its token is, and the token. While there is one,
   * `hidden` says whether the table sees it on the map.
   */
  sceneId: id.optional(),
  tokenId: id.optional(),
  /** Which letter tells it apart for the game master while it has no number. */
  tag: z.number().int().positive().optional(),
});
export type Combatant = z.infer<typeof combatantSchema>;

export const combatSchema = z.strictObject({
  /** In turn order. */
  combatants: z.array(combatantSchema).max(COMBAT_LIMITS.combatants),
  /** 0 while it is being prepared. */
  round: z.number().int().min(0),
  turnId: id.nullable(),
  /** How many monsters of each name have been numbered. */
  numbered: z.record(z.string(), z.number().int().positive()),
});
export type Combat = z.infer<typeof combatSchema>;

/** The scene being prepared and the point of it to put tokens around. */
const place = z.strictObject({
  sceneId: id,
  x: z.number().min(-100_000).max(100_000),
  y: z.number().min(-100_000).max(100_000),
});

/** Where the turn was when the button was pressed: a second press must not pass twice. */
const turn = { round: z.number().int().min(0), turnId: id.nullable() };

export const combatActionSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("addMonsters"),
    monsterId: id,
    count: z.number().int().min(1).max(COMBAT_LIMITS.group),
    hidden: z.boolean(),
    /** Puts their tokens on the map too. */
    place: place.optional(),
  }),
  /** Only the tokens: an encounter left ready on a scene, before there is a fight. */
  z.strictObject({
    type: z.literal("prepareMonsters"),
    monsterId: id,
    count: z.number().int().min(1).max(COMBAT_LIMITS.group),
    hidden: z.boolean(),
    place,
  }),
  /** Brings into the combat the creatures whose tokens are on a scene. */
  z.strictObject({
    type: z.literal("addFromScene"),
    sceneId: id,
    /** Only these; all the creatures of the scene without it. */
    tokenIds: z.array(id).min(1).max(COMBAT_LIMITS.combatants).optional(),
    /** Adds the ready characters of the room too. */
    characters: z.boolean().default(false),
    /** Shows their tokens to the table. */
    reveal: z.boolean().default(false),
  }),
  /** Puts on the map the token of one that has none there. */
  z.strictObject({ type: z.literal("place"), id, place }),
  z.strictObject({
    type: z.literal("addCharacters"),
    characterIds: z.array(id).min(1).max(COMBAT_LIMITS.group),
  }),
  z.strictObject({ type: z.literal("remove"), id }),
  z.strictObject({
    type: z.literal("update"),
    id,
    name: z.string().trim().min(1).max(COMBAT_LIMITS.name).optional(),
    hidden: z.boolean().optional(),
    surprised: z.boolean().optional(),
  }),
  z.strictObject({
    type: z.literal("setInitiative"),
    id,
    value: initiative.nullable(),
  }),
  /** Rolls for whoever has none yet: only the monsters, or the characters too. */
  z.strictObject({
    type: z.literal("rollInitiative"),
    scope: z.enum(["monsters", "all"]),
  }),
  /** Breaks a tie: moves past a neighbour with the same initiative. */
  z.strictObject({
    type: z.literal("move"),
    id,
    direction: z.union([z.literal(1), z.literal(-1)]),
  }),
  z.strictObject({ type: z.literal("start") }),
  z.strictObject({ type: z.literal("next"), ...turn }),
  z.strictObject({ type: z.literal("previous"), ...turn }),
  z.strictObject({ type: z.literal("damage"), id, amount }),
  z.strictObject({ type: z.literal("heal"), id, amount }),
  z.strictObject({
    type: z.literal("condition"),
    id,
    conditionId: id,
    on: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("end"),
    /** Takes the tokens of the enemies off the map too. */
    removeTokens: z.boolean().default(false),
  }),
]);
export type CombatAction = z.input<typeof combatActionSchema>;

const section = z.enum([
  "traits",
  "actions",
  "bonusActions",
  "reactions",
  "legendary",
]);
const entryIndex = z.number().int().min(0).max(40);
/** Which of the damage amounts of an entry. */
const damageOption = z.number().int().min(0).max(10);
const rollMode = z
  .enum(["normal", "advantage", "disadvantage"])
  .default("normal");

/** An attack of a monster against someone in the combat: the server says if it hits. */
export const combatAttackSchema = z.strictObject({
  /** Chosen by the client, the same on every retry of one attack. */
  requestId: z.string().regex(/^[A-Za-z0-9_-]{8,60}$/),
  combatantId: id,
  targetId: id,
  section,
  index: entryIndex,
  /** The damage amounts to throw together if it hits. */
  options: z.array(damageOption).min(1).max(11).default([0]),
  mode: rollMode,
  hidden: z.boolean().default(false),
});
export type CombatAttackRequest = z.input<typeof combatAttackSchema>;

/** A roll with a monster's stat block, asked for by the game master. */
export const combatRollSchema = z.strictObject({
  /** Chosen by the client, the same on every retry of one throw. */
  requestId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  combatantId: id,
  roll: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("attack"),
      section,
      index: entryIndex,
    }),
    z.strictObject({
      kind: z.literal("damage"),
      section,
      index: entryIndex,
      option: damageOption,
      critical: z.boolean().default(false),
    }),
    z.strictObject({
      kind: z.literal("save"),
      ability: z.enum(["str", "dex", "con", "int", "wis", "cha"]),
    }),
  ]),
  mode: rollMode,
  hidden: z.boolean().default(false),
});
export type CombatRollRequest = z.input<typeof combatRollSchema>;

export type CombatantHealth = "healthy" | "hurt" | "down";

/** What the game master gets of each combatant. */
export interface GmCombatant {
  id: string;
  kind: "character" | "monster";
  characterId?: string;
  monsterId?: string;
  name: string;
  hidden: boolean;
  initiative: number | null;
  initiativeBonus: number;
  surprised: boolean;
  health: CombatantHealth;
  hitPoints: { current: number; max: number; temp: number };
  armorClass: number;
  conditions: string[];
  /** Its token on the map, if it is a monster that has one. */
  token?: { sceneId: string; tokenId: string; hidden: boolean };
  /** Whether it can swap places with the neighbour above or below (a tie). */
  canMoveUp: boolean;
  canMoveDown: boolean;
}

export interface GmCombatView {
  audience: "gm";
  round: number;
  turnId: string | null;
  combatants: GmCombatant[];
}

/**
 * What players and screens get: only who is visible, in order, and roughly how each one is.
 * No numbers of any kind, and nothing that shows that someone is hidden.
 */
export interface PublicCombatant {
  id: string;
  kind: "character" | "monster";
  name: string;
  health: CombatantHealth;
  /** Only for the player whose character it is. */
  mine?: boolean;
  characterId?: string;
  needsInitiative?: boolean;
  /** Its tokens among those the table sees on the map, to mark them there. */
  tokenIds?: string[];
}

export interface PublicCombatView {
  audience: "public";
  round: number;
  turnId: string | null;
  /** Who goes after the one whose turn it is. */
  nextId: string | null;
  combatants: PublicCombatant[];
}
