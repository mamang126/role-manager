import { useCallback, useEffect, useState } from "react";
import {
  parseMarks,
  setMark,
  startTurn,
  type Mark,
  type TurnMarks,
} from "./marks";

const AUTO_KEY = "role-manager.turn.auto";

/** Storage can be missing or full (private browsing): the help works without it. */
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Kept only while the page is open.
  }
}

/**
 * The marks of a character and the choice of opening the help by itself. `turn` names the turn
 * being played, and `onNewTurn` runs once when one of theirs begins.
 */
export function useTurnMarks(
  characterId: string,
  turn: string | undefined,
  onNewTurn: (auto: boolean) => void,
) {
  const key = `role-manager.turn.${characterId}`;
  const [marks, setMarks] = useState<TurnMarks>(() => parseMarks(read(key)));
  const [auto, setAutoState] = useState(() => read(AUTO_KEY) === "1");

  // From the latest marks: one may be set while the server answers another.
  const save = useCallback(
    (change: (current: TurnMarks) => TurnMarks) => {
      setMarks((current) => {
        const next = change(current);
        write(key, JSON.stringify(next));
        return next;
      });
    },
    [key],
  );

  useEffect(() => {
    if (startTurn(marks, turn) === marks) return;
    save((current) => startTurn(current, turn));
    onNewTurn(auto);
    // Only a change of turn starts one over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn]);

  return {
    spent: new Set(marks.spent),
    mark: (mark: Mark, spent: boolean) =>
      save((current) => setMark(current, mark, spent)),
    reset: () => save((current) => ({ ...current, spent: [] })),
    auto,
    setAuto: (value: boolean) => {
      setAutoState(value);
      write(AUTO_KEY, value ? "1" : "0");
    },
  };
}
