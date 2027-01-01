import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../../lib/errors";
import { queryClient } from "../../lib/queryClient";
import { newRequestId, rollsQuery, sendRoll, type RollMode } from "./api";
import { EMPTY_POOL, poolFormula, type Pool } from "./pool";
import { useDicePreferences } from "./preferences";

/**
 * The state of a free roll: the dice chosen (or the formula typed), the mode, and sending it.
 * Shared by the launchers of the room page and of the board panel. Every change forgets the
 * request id, so sending again after a change is a new throw, and after a network error the
 * same one.
 */
export function useRollSender(roomId: string, isGm: boolean) {
  const { t } = useTranslation();
  const { color } = useDicePreferences();
  const [formula, setFormula] = useState("");
  const [pool, setPool] = useState<Pool>(EMPTY_POOL);
  const [mode, setModeState] = useState<RollMode>("normal");
  const [hidden, setHiddenState] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // Kept until the server answers, so sending again is the same throw.
  const request = useRef<string>(undefined);

  /** Advantage is about a single d20: without one there is nothing to ask. */
  const oneD20 = /(^|[+-])\s*1?d20(?!\d)/i.test(formula);

  function choosePool(next: Pool) {
    request.current = undefined;
    setPool(next);
    setFormula(poolFormula(next));
  }
  function typeFormula(text: string) {
    request.current = undefined;
    setFormula(text);
    setPool(EMPTY_POOL);
  }
  function clear() {
    choosePool(EMPTY_POOL);
  }
  function setMode(next: RollMode) {
    request.current = undefined;
    setModeState(next);
  }
  function setHidden(next: boolean) {
    request.current = undefined;
    setHiddenState(next);
  }

  async function send() {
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
    void queryClient.invalidateQueries({
      queryKey: rollsQuery(roomId).queryKey,
    });
  }

  return {
    formula,
    pool,
    mode,
    hidden,
    busy,
    error,
    oneD20,
    choosePool,
    typeFormula,
    clear,
    setMode,
    setHidden,
    send,
  };
}
