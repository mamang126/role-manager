import { useTranslation } from "react-i18next";
import { useCombatText } from "../../i18n/combat";
import type { FullCharacter } from "../characters/api";
import { BreakdownList, signed } from "../characters/BreakdownValue";
import type { Play } from "../characters/usePlay";
import { RollButton } from "../dice/DiceButton";
import { TurnHelp } from "../turn/TurnHelp";
import { noticeFor, TurnNotice } from "./TurnBanner";
import { useCombat } from "./useCombat";

/**
 * On top of the sheet: roll initiative when a combat starts, know when it is your turn and
 * what you can do with it. The game master looking at the sheet only gets the latter.
 */
export function SheetCombat({
  character,
  play,
}: {
  character: FullCharacter;
  play: Play;
}) {
  const combat = useCombat(character.roomId);
  const mine =
    combat?.audience === "public"
      ? combat.combatants.find((x) => x.characterId === character.id)
      : undefined;
  const notice =
    combat?.audience === "public" && mine && !mine.needsInitiative
      ? noticeFor(combat, mine.id)
      : undefined;
  // The id of a combatant is new in every combat, so a round number does not repeat.
  const turn =
    notice === "yourTurn" && combat?.audience === "public"
      ? `${mine!.id}:${combat.round}`
      : undefined;
  return (
    <>
      {mine &&
        (mine.needsInitiative ? (
          <Initiative character={character} />
        ) : (
          <TurnNotice notice={notice} />
        ))}
      <TurnHelp character={character} play={play} turn={turn} />
    </>
  );
}

function Initiative({ character }: { character: FullCharacter }) {
  const { t } = useTranslation();
  const c = useCombatText();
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
