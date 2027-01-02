/*
 * What has already been spent this turn, marked by hand (PV-2). It is kept in the browser:
 * it only matters to whoever is playing, and the server does not adjudicate a turn.
 */

const MARKS = ["action", "bonus", "movement", "reaction", "slot"] as const;
export type Mark = (typeof MARKS)[number];

export interface TurnMarks {
  /** The turn of the combat they belong to, once one has been played. */
  turn?: string;
  spent: Mark[];
}

export function parseMarks(raw: string | null): TurnMarks {
  let stored: unknown;
  try {
    stored = JSON.parse(raw ?? "");
  } catch {
    return { spent: [] };
  }
  if (typeof stored !== "object" || stored === null) return { spent: [] };
  const { turn, spent } = stored as { turn?: unknown; spent?: unknown };
  return {
    ...(typeof turn === "string" ? { turn } : {}),
    spent: Array.isArray(spent) ? MARKS.filter((m) => spent.includes(m)) : [],
  };
}

/** Everything comes back when a new turn of theirs begins; reloading in the middle does not. */
export function startTurn(
  marks: TurnMarks,
  turn: string | undefined,
): TurnMarks {
  return turn === undefined || turn === marks.turn
    ? marks
    : { turn, spent: [] };
}

export function setMark(
  marks: TurnMarks,
  mark: Mark,
  spent: boolean,
): TurnMarks {
  const others = marks.spent.filter((m) => m !== mark);
  return { ...marks, spent: spent ? [...others, mark] : others };
}
