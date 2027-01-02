import type {
  GmCombatant,
  GmCombatView,
  PublicCombatView,
} from "@role-manager/protocol";

/*
 * What the combat draws on the map (D-93): a ring on whoever has the turn, and the fallen
 * dimmed. Tokens are named by id; which ones belong to whom comes from the combat.
 */

export interface CombatMarks {
  turn: readonly string[];
  down: readonly string[];
}

export const NO_MARKS: CombatMarks = { turn: [], down: [] };

type Token = { id: string; characterId?: string | null | undefined };

/** The tokens of a combatant among these: a monster has its own, a sheet may have several. */
const tokensOf = (c: GmCombatant, tokens: readonly Token[]) =>
  tokens
    .filter((t) =>
      c.characterId
        ? t.characterId === c.characterId
        : t.id === c.token?.tokenId,
    )
    .map((t) => t.id);

/** Whose token this is, if it is in the combat. */
export const combatantOfToken = (
  combat: GmCombatView | null,
  token: Token,
): GmCombatant | undefined =>
  combat?.combatants.find((c) => tokensOf(c, [token]).length > 0);

export function gmMarks(
  combat: GmCombatView | null,
  tokens: readonly Token[],
): CombatMarks {
  if (!combat) return NO_MARKS;
  return {
    turn: combat.combatants
      .filter((c) => combat.round > 0 && c.id === combat.turnId)
      .flatMap((c) => tokensOf(c, tokens)),
    down: combat.combatants
      .filter((c) => c.health === "down")
      .flatMap((c) => tokensOf(c, tokens)),
  };
}

/** For the screen: the server only names tokens the table sees. */
export function publicMarks(combat: PublicCombatView | null): CombatMarks {
  if (!combat) return NO_MARKS;
  return {
    turn: combat.combatants
      .filter((c) => combat.round > 0 && c.id === combat.turnId)
      .flatMap((c) => c.tokenIds ?? []),
    down: combat.combatants
      .filter((c) => c.health === "down")
      .flatMap((c) => c.tokenIds ?? []),
  };
}
