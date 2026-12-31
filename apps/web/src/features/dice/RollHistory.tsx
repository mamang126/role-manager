import { DICE_COLORS } from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useDicePickerText } from "../../i18n/dicePicker";
import { FormError, inputClass } from "../../components/Field";
import { api } from "../../lib/api";
import { errorText } from "../../lib/errors";
import { queryClient } from "../../lib/queryClient";
import { useRoomEvents } from "../rooms/useRoomEvents";
import { DicePicker } from "./DicePicker";
import { EMPTY_POOL, poolFormula, type Pool } from "./pool";
import { useDicePreferences } from "./preferences";
import { newRequestId, rollsQuery, sendRoll, type RollMode } from "./api";
import { RollBreakdown, useRollTitle } from "./RollBreakdown";

/** Others' results appear once their dice have stopped, not before. */
const REVEAL_DELAY_MS = 1600;

/** The rolls of the room, live, and a box for free ones. */
export function RollHistory({
  roomId,
  isGm,
}: {
  roomId: string;
  isGm: boolean;
}) {
  const { t } = useTranslation();
  const title = useRollTitle();
  const p = useDicePickerText();
  const { color } = useDicePreferences();
  const { data: rolls } = useQuery(rollsQuery(roomId));
  const [formula, setFormula] = useState("");
  const [pool, setPool] = useState<Pool>(EMPTY_POOL);
  /** Advantage is about a single d20: without one there is nothing to ask. */
  const oneD20 = /(^|[+-])\s*1?d20(?!\d)/i.test(formula);
  const [mode, setMode] = useState<RollMode>("normal");
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // Kept until the server answers, so sending again is the same throw.
  const request = useRef<string>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const refresh = () =>
    void queryClient.invalidateQueries({
      queryKey: rollsQuery(roomId).queryKey,
    });
  useRoomEvents(
    roomId,
    (event) => {
      if (event.type !== "roll.new") return;
      clearTimeout(timer.current);
      timer.current = setTimeout(refresh, REVEAL_DELAY_MS);
    },
    refresh,
  );
  useEffect(() => () => clearTimeout(timer.current), []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    request.current ??= newRequestId();
    const result = await sendRoll(
      {
        roomId,
        formula,
        mode: oneD20 ? mode : "normal",
        hidden: isGm && hidden,
        color,
      },
      request.current,
    );
    setBusy(false);
    if (result.error !== "network") request.current = undefined;
    if (!result.ok) {
      setError(
        result.status === 400 ? t("dice.badFormula") : errorText(t, result),
      );
      return;
    }
    refresh();
  }

  async function reveal(id: string) {
    const result = await api("POST", `/api/rooms/${roomId}/rolls/${id}/reveal`);
    if (!result.ok) setError(errorText(t, result));
    refresh();
  }

  return (
    <section className="flex flex-col gap-3" aria-labelledby="room-rolls">
      <h2 id="room-rolls" className="text-lg font-semibold">
        {t("dice.history")}
      </h2>
      <form onSubmit={onSubmit} className="flex flex-col gap-2">
        <DicePicker
          pool={pool}
          onChange={(next) => {
            request.current = undefined;
            setPool(next);
            setFormula(poolFormula(next));
          }}
        />
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer py-2">
            {p("typed")}
          </summary>
          <label className="flex flex-col gap-1 font-medium">
            {t("dice.formula")}
            <input
              className={inputClass}
              value={formula}
              maxLength={60}
              placeholder="1d20+3"
              autoComplete="off"
              onChange={(e) => {
                request.current = undefined;
                setFormula(e.target.value);
                setPool(EMPTY_POOL);
              }}
            />
          </label>
        </details>
        {oneD20 && (
          <label className="flex flex-col gap-1 text-sm font-medium">
            {t("dice.mode")}
            <select
              className={inputClass}
              value={mode}
              onChange={(e) => {
                request.current = undefined;
                setMode(e.target.value as RollMode);
              }}
            >
              <option value="normal">{t("dice.modes.normal")}</option>
              <option value="advantage">{t("dice.modes.advantage")}</option>
              <option value="disadvantage">
                {t("dice.modes.disadvantage")}
              </option>
            </select>
          </label>
        )}
        {formula.trim() && (
          <p className="flex items-center justify-between gap-2">
            <span>
              {p("chosen")} <strong className="text-lg">{formula}</strong>
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                request.current = undefined;
                setPool(EMPTY_POOL);
                setFormula("");
              }}
            >
              {p("clear")}
            </Button>
          </p>
        )}
        {isGm && (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5"
              checked={hidden}
              onChange={(e) => {
                request.current = undefined;
                setHidden(e.target.checked);
              }}
            />
            {t("dice.hidden")}
          </label>
        )}
        <Button type="submit" disabled={busy || !formula.trim()}>
          {t("dice.roll")}
        </Button>
        <FormError message={error} />
      </form>
      {rolls?.length === 0 && <p>{t("dice.empty")}</p>}
      <ul className="flex flex-col gap-2" aria-live="polite">
        {rolls?.map((roll) => (
          <li key={roll.id} className="rounded-md border border-border p-3">
            <p className="text-sm">
              {roll.color && (
                <span
                  aria-hidden="true"
                  className="mr-1 inline-block size-3 rounded-full border border-border"
                  style={{ backgroundColor: DICE_COLORS[roll.color] }}
                />
              )}
              <span className="font-semibold">
                {roll.characterName ?? roll.userName}
              </span>
              {" · "}
              {title(roll)}
              {roll.hidden && (
                <span className="text-muted-foreground">
                  {" "}
                  · {roll.revealed ? t("dice.wasRevealed") : t("dice.onlyYou")}
                </span>
              )}
            </p>
            <RollBreakdown roll={roll} />
            {isGm && roll.hidden && !roll.revealed && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void reveal(roll.id)}
              >
                {t("dice.reveal")}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
