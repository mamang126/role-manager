import { useTranslation } from "react-i18next";
import { useCombatText } from "../../i18n/combat";
import type { FullCharacter } from "../characters/api";
import { BreakdownList, signed } from "../characters/BreakdownValue";
import { RollButton } from "../dice/DiceButton";
import { noticeFor, TurnNotice } from "./TurnBanner";
import { useCombat } from "./useCombat";

/**
 * On top of the player's own sheet: roll initiative when a combat starts, and know when it
 * is their turn. The game master looking at the sheet gets nothing here.
 */
export function SheetCombat({ character }: { character: FullCharacter }) {
  const { t } = useTranslation();
  const c = useCombatText();
  const combat = useCombat(character.roomId);
  if (!combat || combat.audience !== "public") return null;
  const mine = combat.combatants.find((x) => x.characterId === character.id);
  if (!mine) return null;
  if (!mine.needsInitiative) {
    return <TurnNotice notice={noticeFor(combat, mine.id)} />;
  }
  const { initiative } = character.sheet;
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-primary p-3 text-center">
      <p role="status" className="font-semibold">
        {c("banner.initiative")}
      </p>
      <RollButton
        target={{
          check: { kind: "initiative" },
          title: t("characters.sheet.initiative"),
          dice: initiative.total ? `1d20 ${signed(initiative.total)}` : "1d20",
          details: <BreakdownList breakdown={initiative} />,
        }}
        shown={signed(initiative.total)}
        className="min-h-12 rounded-lg bg-primary px-5 text-lg font-bold text-primary-foreground hover:bg-primary/90"
      >
        {c("banner.roll")} {signed(initiative.total)}
      </RollButton>
    </div>
  );
}
