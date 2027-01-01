import type { BoardToken } from "./boardState";
import { isPendingId } from "./tokenOutbox";

/*
 * The token of the whole group on a kingdom map (D-89). The server and the protocol have no
 * such thing as a «group token»: it is a token with no character whose name is the translated
 * «El grupo». That is the whole of how it is told from any other, so:
 * - a token the game master renamed is no longer the group's, and the button puts a new one;
 * - a token made by hand with that very name is taken for the group's;
 * - only one token is removed per press, and never one with another name or a character.
 */

/** The token that stands for the group, if there is one. */
export function findGroupToken(
  tokens: readonly BoardToken[],
  name: string,
): BoardToken | undefined {
  return tokens.find((token) => !token.characterId && token.name === name);
}

export type GroupAction =
  | { kind: "add" }
  | { kind: "remove"; tokenId: string }
  /** Its own add has not been confirmed yet: pressing again would undo it at once. */
  | { kind: "wait" };

/** What the button does now. */
export function groupAction(
  tokens: readonly BoardToken[],
  name: string,
): GroupAction {
  const found = findGroupToken(tokens, name);
  if (!found) return { kind: "add" };
  return isPendingId(found.id)
    ? { kind: "wait" }
    : { kind: "remove", tokenId: found.id };
}
