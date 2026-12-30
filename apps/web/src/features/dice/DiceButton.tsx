import { useTranslation } from "react-i18next";
import { useRoller, type RollTarget } from "./RollDialog";

/** One tap from a number of the sheet to its dice. */
export function DiceButton(target: RollTarget) {
  const { t } = useTranslation();
  const roller = useRoller();
  if (!roller) return null;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={t("dice.rollOf", { what: target.title })}
      onClick={() => roller.open(target)}
      className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md border border-primary text-lg hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span aria-hidden="true">🎲</span>
    </button>
  );
}
