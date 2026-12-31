import { DICE_COLORS, type DiceColor } from "@role-manager/protocol";
import type { RollCheck } from "@role-manager/system-dnd5e";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDisplayText } from "../../i18n/displays";
import { api } from "../../lib/api";
import type { Die, RollMode } from "./api";
import { rollTitle } from "./RollBreakdown";
import { signed } from "../characters/BreakdownValue";

/** A roll as the server gives it to a screen of the table. */
export interface TableRoll {
  id: string;
  name: string;
  kind?: RollCheck["kind"];
  /** The ability, skill or weapon, already named. */
  subject?: string;
  formula: string;
  mode: RollMode;
  color?: DiceColor;
  dice: Die[];
  modifier: number;
  total: number;
  natural?: number;
}

/** The dice of whoever threw stop first; the screen does not give the result away. */
const SHOW_DELAY_MS = 1600;
const SHOWN_MS = 12_000;
const MOST_SHOWN = 3;

/** The rolls to show now: each announced one, for a while. */
export function useTableRolls() {
  const [shown, setShown] = useState<TableRoll[]>([]);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  const later = useCallback((task: () => void, ms: number) => {
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      task();
    }, ms);
    timers.current.add(timer);
  }, []);
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const onRoll = useCallback(
    (rollId: string) => {
      later(() => {
        void api<TableRoll[]>("GET", "/api/displays/rolls").then((result) => {
          const roll = result.data?.find((r) => r.id === rollId);
          if (!roll) return;
          setShown((list) =>
            [roll, ...list.filter((r) => r.id !== rollId)].slice(0, MOST_SHOWN),
          );
          later(
            () => setShown((list) => list.filter((r) => r.id !== rollId)),
            SHOWN_MS,
          );
        });
      }, SHOW_DELAY_MS);
    },
    [later],
  );

  return { shown, onRoll };
}

/** Over the board, big enough to read from a chair. Nothing to touch. */
export function TableRolls({ rolls }: { rolls: TableRoll[] }) {
  const { t } = useTranslation();
  const d = useDisplayText();
  return (
    <ul
      aria-label={d("rolls.title")}
      aria-live="polite"
      className="pointer-events-none absolute right-4 bottom-4 z-10 flex max-w-[min(28rem,90vw)] flex-col-reverse gap-3"
    >
      {rolls.map((roll) => (
        <li
          key={roll.id}
          className="flex items-center gap-4 rounded-lg border-2 border-white/40 bg-slate-950/90 px-5 py-3 text-white shadow-lg"
          style={
            roll.color ? { borderColor: DICE_COLORS[roll.color] } : undefined
          }
        >
          <span className="text-6xl font-bold tabular-nums">{roll.total}</span>
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-2xl font-semibold">{roll.name}</span>
            <span className="text-xl">
              {rollTitle(
                t,
                {
                  formula: roll.formula,
                  ...(roll.kind
                    ? {
                        label: {
                          kind: roll.kind,
                          id: roll.subject ?? "",
                          name: roll.subject ?? "",
                        },
                      }
                    : {}),
                },
                // The names arrive resolved: a screen cannot ask for the manual.
                { ability: (name) => name, skill: (name) => name },
              )}
              {roll.mode !== "normal" && ` · ${t(`dice.modes.${roll.mode}`)}`}
            </span>
            <span className="text-base text-slate-300">
              {d("rolls.dice", {
                dice: roll.dice
                  .map((die) =>
                    die.kept
                      ? String(die.value)
                      : `${die.value} (${t("dice.discarded")})`,
                  )
                  .join(", "),
              })}
              {roll.modifier !== 0 && ` · ${signed(roll.modifier)}`}
            </span>
            {(roll.natural === 20 || roll.natural === 1) && (
              <span className="text-xl font-bold text-amber-300">
                {t(roll.natural === 20 ? "dice.natural20" : "dice.natural1")}
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
