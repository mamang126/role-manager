import type {
  Combat,
  Combatant,
  CombatantHealth,
  GmCombatant,
  GmCombatView,
  PublicCombatView,
} from "@role-manager/protocol";

/*
 * Turn order of a combat (F5-3) and what each audience sees of it. Pure: every function
 * returns a new combat. It knows nothing about any game system beyond initiative, turns and
 * hit points; the server brings the numbers.
 */

export const emptyCombat = (): Combat => ({
  combatants: [],
  round: 0,
  turnId: null,
  numbered: {},
});

const isDown = (c: Combatant) =>
  c.hitPoints !== undefined && c.hitPoints.damage >= c.hitPoints.max;

/**
 * Whether the turn stops at it: it needs an initiative, and a monster at 0 hit points is
 * dead. A character at 0 keeps its turns, to throw death saves.
 */
const canAct = (c: Combatant) => c.initiative !== null && !isDown(c);

/** Gives a number to the monsters the table can see for the first time. */
function numberVisible(combat: Combat): Combat {
  const numbered = { ...combat.numbered };
  const combatants = combat.combatants.map((c) => {
    if (c.kind !== "monster" || c.hidden || c.number !== null) return c;
    const number = (numbered[c.name!] ?? 0) + 1;
    numbered[c.name!] = number;
    return { ...c, number };
  });
  return { ...combat, combatants, numbered };
}

/** Puts one after everyone with the same or higher initiative; without one, at the end. */
function insert(list: readonly Combatant[], item: Combatant): Combatant[] {
  const at =
    item.initiative === null
      ? list.length
      : list.findIndex(
          (c) => c.initiative === null || c.initiative < item.initiative!,
        );
  const index = at < 0 ? list.length : at;
  return [...list.slice(0, index), item, ...list.slice(index)];
}

export function addCombatants(
  combat: Combat,
  added: readonly Combatant[],
): Combat {
  return numberVisible({
    ...combat,
    combatants: added.reduce(
      (list, item) =>
        insert(
          list,
          // Only those that may go without a number need a letter.
          item.kind === "monster" && item.hidden && item.tag === undefined
            ? { ...item, tag: freeTag(list, item.name) }
            : item,
        ),
      [...combat.combatants],
    ),
  });
}

/** Where the turn goes from `index`, forwards or backwards, and how the round changes. */
function step(
  list: readonly Combatant[],
  index: number,
  direction: 1 | -1,
): { id: string; rounds: number } | undefined {
  for (let i = 1; i <= list.length; i++) {
    const at = index + i * direction;
    const c = list[((at % list.length) + list.length) % list.length]!;
    if (canAct(c)) return { id: c.id, rounds: Math.floor(at / list.length) };
  }
  return undefined;
}

export function removeCombatant(combat: Combat, id: string): Combat {
  const index = combat.combatants.findIndex((c) => c.id === id);
  if (index < 0) return combat;
  const combatants = combat.combatants.filter((c) => c.id !== id);
  let { turnId, round } = combat;
  if (turnId === id) {
    // The turn passes to whoever came next.
    const next = step(combat.combatants, index, 1);
    turnId = next && next.id !== id ? next.id : null;
    if (turnId !== null) round += next!.rounds;
  }
  return { ...combat, combatants, turnId, round };
}

export function setInitiative(
  combat: Combat,
  id: string,
  value: number | null,
): Combat {
  const item = combat.combatants.find((c) => c.id === id);
  if (!item || item.initiative === value) return combat;
  const rest = combat.combatants.filter((c) => c.id !== id);
  return {
    ...combat,
    combatants: insert(rest, { ...item, initiative: value }),
  };
}

const tied = (a: Combatant | undefined, b: Combatant | undefined) =>
  a !== undefined && b !== undefined && a.initiative === b.initiative;

export function moveCombatant(
  combat: Combat,
  id: string,
  direction: 1 | -1,
): Combat {
  const list = [...combat.combatants];
  const index = list.findIndex((c) => c.id === id);
  const other = index + direction;
  if (index < 0 || !tied(list[index], list[other])) return combat;
  [list[index], list[other]] = [list[other]!, list[index]!];
  return { ...combat, combatants: list };
}

export function updateCombatant(
  combat: Combat,
  id: string,
  patch: {
    name?: string | undefined;
    hidden?: boolean | undefined;
    surprised?: boolean | undefined;
    hitPoints?: Combatant["hitPoints"];
    conditions?: string[] | undefined;
  },
): Combat {
  const combatants = combat.combatants.map((c) => {
    if (c.id !== id) return c;
    const next: Combatant = {
      ...c,
      hidden: patch.hidden ?? c.hidden,
      surprised: patch.surprised ?? c.surprised,
      hitPoints: patch.hitPoints ?? c.hitPoints,
      conditions: patch.conditions ?? c.conditions,
    };
    if (c.kind === "monster" && patch.name && patch.name !== c.name) {
      next.name = patch.name;
      next.number = null;
    }
    // A character is never hidden: the table knows its own party.
    if (c.kind === "character") next.hidden = false;
    return next;
  });
  return numberVisible({ ...combat, combatants });
}

/** Round 1 begins. `undefined` if someone has no initiative yet or nobody can act. */
export function startCombat(combat: Combat): Combat | undefined {
  if (combat.round > 0) return combat;
  if (combat.combatants.some((c) => c.initiative === null)) return undefined;
  const first = combat.combatants.find(canAct);
  return first && { ...combat, round: 1, turnId: first.id };
}

export function passTurn(combat: Combat, direction: 1 | -1): Combat {
  if (combat.round === 0) return combat;
  const index = combat.combatants.findIndex((c) => c.id === combat.turnId);
  const from = index >= 0 ? index : direction === 1 ? -1 : 0;
  const to = step(combat.combatants, from, direction);
  if (!to) return combat;
  const round = index >= 0 ? combat.round + to.rounds : combat.round;
  // There is nothing before the first turn of the first round.
  if (round < 1) return combat;
  return { ...combat, round, turnId: to.id };
}

/** What the server knows of a character from its sheet. */
export interface CombatCharacter {
  name: string;
  ownerId: string;
  hitPoints: { current: number; max: number; temp: number };
  armorClass: number;
  initiativeBonus: number;
  conditions: string[];
}

export type CombatCharacters = ReadonlyMap<string, CombatCharacter>;

/** Takes out the characters that are no longer in the room. */
export function pruneCombat(
  combat: Combat,
  characters: CombatCharacters,
): Combat {
  return combat.combatants
    .filter((c) => c.kind === "character" && !characters.has(c.characterId!))
    .reduce((next, gone) => removeCombatant(next, gone.id), combat);
}

/** «Goblin», or «Goblin 2» once there has been more than one. */
export function combatantName(
  combat: Combat,
  c: Combatant,
  characters: CombatCharacters,
): string {
  if (c.kind === "character") {
    return characters.get(c.characterId!)?.name ?? "";
  }
  const several = (combat.numbered[c.name!] ?? 0) > 1;
  return several && c.number !== null ? `${c.name} ${c.number}` : c.name!;
}

function health(current: number, max: number): CombatantHealth {
  return current <= 0 ? "down" : current < max ? "hurt" : "healthy";
}

const monsterHitPoints = (c: Combatant) => {
  const { max, damage, temp } = c.hitPoints!;
  return { current: Math.max(0, max - damage), max, temp };
};

const letter = (tag: number) => String.fromCharCode(65 + ((tag - 1) % 26));

/**
 * The name the game master sees: a hidden monster without a number yet is told apart by a
 * letter, which the table never sees.
 */
export function gmName(
  combat: Combat,
  c: Combatant,
  characters: CombatCharacters,
): string {
  if (c.kind === "monster" && c.number === null) {
    return `${c.name} (${letter(c.tag ?? 1)})`;
  }
  return combatantName(combat, c, characters);
}

/** The lowest letter no other monster of that name without a number is using. */
export function freeTag(
  list: readonly Combatant[],
  name: string | undefined,
): number {
  const used = new Set(
    list
      .filter((c) => c.name === name && c.number === null)
      .map((c) => c.tag ?? 0),
  );
  let tag = 1;
  while (used.has(tag)) tag += 1;
  return tag;
}

export function linkToken(
  combat: Combat,
  id: string,
  sceneId: string,
  tokenId: string,
): Combat {
  return {
    ...combat,
    combatants: combat.combatants.map((c) =>
      c.id === id && c.kind === "monster" ? { ...c, sceneId, tokenId } : c,
    ),
  };
}

/**
 * Links a creature back to its token after it was taken off its map and put there again
 * (undo): a piece of the same creature, with the same name, that is nobody's.
 */
export function adoptTokens(
  combat: Combat,
  /** The pieces of a scene that may be taken back. */
  tokensOf: (
    sceneId: string,
  ) => readonly { id: string; name: string; monsterId: string | null }[],
): Combat {
  const taken = new Set(combat.combatants.flatMap((c) => c.tokenId ?? []));
  let changed = false;
  const combatants = combat.combatants.map((c) => {
    if (c.tokenId || !c.sceneId) return c;
    const name = gmName(combat, c, new Map());
    const found = tokensOf(c.sceneId).find(
      (t) => t.monsterId === c.monsterId && t.name === name && !taken.has(t.id),
    );
    if (!found) return c;
    taken.add(found.id);
    changed = true;
    return { ...c, tokenId: found.id };
  });
  return changed ? { ...combat, combatants } : combat;
}

/**
 * Makes the monsters with a token as visible to the table as the token is on the map.
 * `seen` answers `undefined` for a token that no longer exists: the link is dropped and the
 * monster stays as the table had it.
 */
export function followTokens(
  combat: Combat,
  seen: (c: Combatant) => boolean | undefined,
): Combat {
  let changed = false;
  const combatants = combat.combatants.map((c) => {
    if (!c.tokenId) return c;
    const visible = seen(c);
    if (visible === undefined) {
      changed = true;
      const { tokenId: _gone, ...rest } = c;
      return rest;
    }
    if (c.hidden === !visible) return c;
    changed = true;
    return { ...c, hidden: !visible };
  });
  return changed ? numberVisible({ ...combat, combatants }) : combat;
}

export function gmCombatView(
  combat: Combat,
  characters: CombatCharacters,
  armorClassOf: (monsterId: string) => number,
  tokenHidden: (c: Combatant) => boolean = () => false,
): GmCombatView {
  const combatants = combat.combatants.map((c, i): GmCombatant => {
    const character =
      c.kind === "character" ? characters.get(c.characterId!)! : undefined;
    const hitPoints = character ? character.hitPoints : monsterHitPoints(c);
    const name = gmName(combat, c, characters);
    return {
      id: c.id,
      kind: c.kind,
      ...(c.characterId ? { characterId: c.characterId } : {}),
      ...(c.monsterId ? { monsterId: c.monsterId } : {}),
      name,
      hidden: c.hidden,
      initiative: c.initiative,
      initiativeBonus: character
        ? character.initiativeBonus
        : c.initiativeBonus,
      surprised: c.surprised,
      health: health(hitPoints.current, hitPoints.max),
      hitPoints,
      armorClass: character ? character.armorClass : armorClassOf(c.monsterId!),
      conditions: character ? character.conditions : c.conditions,
      ...(c.tokenId && c.sceneId
        ? {
            token: {
              sceneId: c.sceneId,
              tokenId: c.tokenId,
              hidden: tokenHidden(c),
            },
          }
        : {}),
      canMoveUp: tied(c, combat.combatants[i - 1]),
      canMoveDown: tied(c, combat.combatants[i + 1]),
    };
  });
  return {
    audience: "gm",
    round: combat.round,
    turnId: combat.turnId,
    combatants,
  };
}

/**
 * The turn as the table sees it. While a hidden creature has it, the table keeps seeing the
 * last visible one before it, with its round: passing to a hidden turn changes nothing.
 */
function publicTurn(combat: Combat): { turnId: string | null; round: number } {
  const list = combat.combatants;
  const index = list.findIndex((c) => c.id === combat.turnId);
  const nothing = { turnId: null, round: 0 };
  if (index < 0) return nothing;
  for (let i = 0; i < list.length; i++) {
    const at = index - i;
    const c = list[(at + list.length) % list.length]!;
    if (c.hidden || (i > 0 && !canAct(c))) continue;
    const round = combat.round + Math.floor(at / list.length);
    return round < 1 ? nothing : { turnId: c.id, round };
  }
  return nothing;
}

/**
 * For players and screens, built field by field from what is visible. `undefined` when there
 * is nothing to show, which includes a combat of hidden creatures only.
 */
export function publicCombatView(
  combat: Combat,
  characters: CombatCharacters,
  viewerId?: string,
  /** The tokens of a combatant that the table sees on the map. */
  tokensOf: (c: Combatant) => string[] = () => [],
): PublicCombatView | undefined {
  const visible = combat.combatants.filter((c) => !c.hidden);
  if (visible.length === 0) return undefined;
  const { turnId, round } = publicTurn(combat);
  const from = visible.findIndex((c) => c.id === turnId);
  const next = combat.round > 0 ? step(visible, from, 1) : undefined;
  return {
    audience: "public",
    round,
    turnId,
    nextId: next && next.id !== turnId ? next.id : null,
    combatants: visible.map((c) => {
      const character =
        c.kind === "character" ? characters.get(c.characterId!)! : undefined;
      const hp = character ? character.hitPoints : monsterHitPoints(c);
      const tokenIds = tokensOf(c);
      return {
        id: c.id,
        kind: c.kind,
        name: combatantName(combat, c, characters),
        health: health(hp.current, hp.max),
        ...(tokenIds.length > 0 ? { tokenIds } : {}),
        // For its own player: which sheet it is and whether they still have to roll.
        ...(character && viewerId === character.ownerId
          ? {
              mine: true,
              characterId: c.characterId!,
              ...(c.initiative === null ? { needsInitiative: true } : {}),
            }
          : {}),
      };
    }),
  };
}
