import { Button, cn } from "@role-manager/ui";
import { EyeOff, Minus, Plus, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { FormError, inputClass } from "../../components/Field";
import { useDicePickerText } from "../../i18n/dicePicker";
import { useRoomText } from "../../i18n/room";
import type { RollMode } from "./api";
import { POOL_FACES, addBonus, addDie, type PoolFaces } from "./pool";
import { useRollSender } from "./useRollSender";

/** `2d6+3` as the button says it: `2d6 +3`. */
const spaced = (formula: string) => formula.trim().replace(/([+-])/g, " $1");

const tap =
  "min-h-11 min-w-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The dice of the room page: tap to add, a modifier, and one button that says what it will
 * throw. The chosen dice sit in a row of fixed height, so the throw button never moves.
 */
export function RollLauncher({
  roomId,
  isGm,
}: {
  roomId: string;
  isGm: boolean;
}) {
  const { t } = useTranslation();
  const p = useDicePickerText();
  const r = useRoomText();
  const sender = useRollSender(roomId, isGm);
  const { pool, formula } = sender;
  const chosen = POOL_FACES.filter((faces) => pool.dice[faces]);
  const ready = formula.trim() !== "";

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void sender.send();
      }}
      className="flex flex-col gap-3"
    >
      <ul
        aria-label={p("pick")}
        className="grid grid-cols-4 gap-2 sm:grid-cols-7"
      >
        {POOL_FACES.map((faces: PoolFaces) => {
          const die = `d${faces}`;
          const count = pool.dice[faces] ?? 0;
          return (
            <li key={faces}>
              <Button
                type="button"
                variant={count ? "default" : "outline"}
                className={cn("h-11 w-full text-base", tap)}
                aria-label={p("addDie", { die })}
                onClick={() => sender.choosePool(addDie(pool, faces, 1))}
              >
                {count ? `${count}${die}` : die}
              </Button>
            </li>
          );
        })}
      </ul>

      <div className="flex min-h-11 flex-wrap items-center gap-2">
        {chosen.length === 0 ? (
          <p className="text-sm text-muted-foreground">{r("diceHelp")}</p>
        ) : (
          <>
            <ul aria-label={r("diceChosen")} className="contents">
              {chosen.map((faces) => {
                const die = `d${faces}`;
                return (
                  <li key={faces}>
                    <Button
                      type="button"
                      variant="outline"
                      className={cn("h-11 gap-1 px-3", tap)}
                      aria-label={p("removeDie", { die })}
                      onClick={() => sender.choosePool(addDie(pool, faces, -1))}
                    >
                      {pool.dice[faces]}
                      {die}
                      <Minus aria-hidden="true" className="size-4" />
                    </Button>
                  </li>
                );
              })}
            </ul>
            <Button
              type="button"
              variant="ghost"
              className={cn("h-11 gap-1 px-3", tap)}
              onClick={sender.clear}
            >
              <X aria-hidden="true" className="size-4" />
              {p("clear")}
            </Button>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label={p("bonus")}
          className="flex items-center gap-1"
        >
          <Button
            type="button"
            variant="outline"
            className={cn("h-11 w-11 px-0", tap)}
            aria-label={p("bonusDown")}
            onClick={() => sender.choosePool(addBonus(pool, -1))}
          >
            <Minus aria-hidden="true" className="size-4" />
          </Button>
          <output className="min-w-10 text-center text-lg font-bold tabular-nums">
            {pool.bonus > 0 ? `+${pool.bonus}` : pool.bonus}
          </output>
          <Button
            type="button"
            variant="outline"
            className={cn("h-11 w-11 px-0", tap)}
            aria-label={p("bonusUp")}
            onClick={() => sender.choosePool(addBonus(pool, 1))}
          >
            <Plus aria-hidden="true" className="size-4" />
          </Button>
        </div>
        {isGm && (
          <Button
            type="button"
            variant={sender.hidden ? "default" : "outline"}
            className={cn("h-11 gap-2 px-3", tap)}
            aria-pressed={sender.hidden}
            aria-label={t("dice.hidden")}
            onClick={() => sender.setHidden(!sender.hidden)}
          >
            <EyeOff aria-hidden="true" className="size-4" />
            {r("hiddenShort")}
          </Button>
        )}
        <Button
          type="submit"
          className="h-11 min-w-40 flex-1 text-base"
          disabled={sender.busy || !ready}
        >
          {ready
            ? r("rollWith", { formula: spaced(formula) })
            : r("rollNothing")}
        </Button>
      </div>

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
            <option value="disadvantage">{t("dice.modes.disadvantage")}</option>
          </select>
        </label>
      )}
      <details className="text-sm">
        <summary className="min-h-11 cursor-pointer py-2">{p("typed")}</summary>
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
      {sender.error && <FormError message={sender.error} />}
    </form>
  );
}
