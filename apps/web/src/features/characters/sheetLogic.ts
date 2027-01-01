import type { Sheet } from "@role-manager/system-dnd5e";
import {
  afterDamage,
  afterHeal,
  currentHitPoints,
  type HitPoints,
} from "@role-manager/system-dnd5e/changes";

/*
 * Small decisions of the character sheet, apart from the components so they can be tested.
 * The hit point rules themselves are the engine's (`afterDamage`, `afterHeal`).
 */

type Spell = Sheet["spellcasting"]["spells"][number];
type Skill = Sheet["skills"][number];

/** The bar turns to danger with half of the hit points or fewer. */
export function healthTone(current: number, max: number): "success" | "danger" {
  return current * 2 <= max ? "danger" : "success";
}

/** Share of the bar that is filled, between 0 and 1. */
export function healthFill(current: number, max: number): number {
  return max > 0 ? Math.min(1, Math.max(0, current / max)) : 0;
}

export interface HealthPreview {
  kind: "left" | "leftWithTemp" | "down" | "atZero" | "up" | "full";
  current: number;
  temp: number;
}

/** How the health will be left after this damage, before applying it. */
export function previewDamage(hp: HitPoints, amount: number): HealthPreview {
  const before = currentHitPoints(hp);
  const after = afterDamage(hp, amount);
  const kind =
    after.current > 0
      ? after.tempHp > 0
        ? "leftWithTemp"
        : "left"
      : before === 0
        ? "atZero"
        : "down";
  return { kind, current: after.current, temp: after.tempHp };
}

/** The same for healing. */
export function previewHeal(hp: HitPoints, amount: number): HealthPreview {
  const before = currentHitPoints(hp);
  const after = afterHeal(hp, amount);
  return {
    kind: after.current === before ? "full" : "up",
    current: after.current,
    temp: after.tempHp,
  };
}

export interface SpellGroups {
  cantrips: Spell[];
  atWill: Spell[];
  prepared: Spell[];
  book: Spell[];
}

/** Spells by what they cost: nothing, a slot, or not prepared yet. Only the data decides. */
export function groupSpells(spells: readonly Spell[]): SpellGroups {
  const byName = (a: Spell, b: Spell) =>
    a.level - b.level || a.name.localeCompare(b.name, "es");
  const pick = (kind: Spell["kind"]) =>
    spells.filter((s) => s.kind === kind).sort(byName);
  return {
    cantrips: pick("cantrip"),
    atWill: pick("at-will"),
    prepared: pick("prepared"),
    book: pick("book"),
  };
}

/** Skills with proficiency first (the best first); the rest in the alphabet. */
export function orderSkills(
  skills: readonly Skill[],
  name: (id: string) => string,
): { good: Skill[]; rest: Skill[] } {
  const byName = (a: Skill, b: Skill) =>
    name(a.id).localeCompare(name(b.id), "es");
  return {
    good: skills
      .filter((s) => s.proficient)
      .sort((a, b) => b.value.total - a.value.total || byName(a, b)),
    rest: skills.filter((s) => !s.proficient).sort(byName),
  };
}

export interface SlotCast {
  /** Whether a spell that costs a slot can be cast now. */
  canCast: boolean;
  /** Slots left now, and after casting one. */
  left: number;
  after: number;
}

export function slotCast(slots: number, slotsUsed: number): SlotCast {
  const left = Math.max(0, slots - slotsUsed);
  return { canCast: left > 0, left, after: Math.max(0, left - 1) };
}

/** The amount typed in the health panel, as a whole number of 1 to 999 (or 0 when empty). */
export function parseAmount(text: string): number {
  const n = Math.floor(Number(text));
  return Number.isFinite(n) ? Math.min(999, Math.max(0, n)) : 0;
}
