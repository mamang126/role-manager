import { Button } from "@role-manager/ui";
import { useTranslation } from "react-i18next";
import { useDicePickerText } from "../../i18n/dicePicker";
import { FormError, inputClass } from "../../components/Field";
import { DicePicker } from "./DicePicker";
import { RollList } from "./RollList";
import { useRollSender } from "./useRollSender";
import type { RollMode } from "./api";

/**
 * The rolls of the room, live, and a box for free ones: the compact version for the side
 * panel of the board. The room page has its own layout (`RollLauncher` and `RollList`).
 */
export function RollHistory({
  roomId,
  isGm,
}: {
  roomId: string;
  isGm: boolean;
}) {
  const { t } = useTranslation();
  const p = useDicePickerText();
  const sender = useRollSender(roomId, isGm);
  const { formula } = sender;

  return (
    <section className="flex flex-col gap-3" aria-labelledby="room-rolls">
      <h2 id="room-rolls" className="text-lg font-semibold">
        {t("dice.history")}
      </h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sender.send();
        }}
        className="flex flex-col gap-2"
      >
        <DicePicker pool={sender.pool} onChange={sender.choosePool} />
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
              onChange={(e) => sender.typeFormula(e.target.value)}
            />
          </label>
        </details>
        {sender.oneD20 && (
          <label className="flex flex-col gap-1 text-sm font-medium">
            {t("dice.mode")}
            <select
              className={inputClass}
              value={sender.mode}
              onChange={(e) => sender.setMode(e.target.value as RollMode)}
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
              onClick={sender.clear}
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
              checked={sender.hidden}
              onChange={(e) => sender.setHidden(e.target.checked)}
            />
            {t("dice.hidden")}
          </label>
        )}
        <Button type="submit" disabled={sender.busy || !formula.trim()}>
          {t("dice.roll")}
        </Button>
        <FormError message={sender.error} />
      </form>
      <RollList roomId={roomId} isGm={isGm} />
    </section>
  );
}
