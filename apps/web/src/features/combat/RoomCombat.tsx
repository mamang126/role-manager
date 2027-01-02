import { Link } from "@tanstack/react-router";
import { useCombatText } from "../../i18n/combat";
import { RoomCard } from "../rooms/RoomCard";
import { noticeFor, TurnNotice } from "./TurnBanner";
import { TurnOrder, useCombatTitle } from "./TurnOrder";
import { useCombat } from "./useCombat";

/** The combat in «Jugar», for a player: what to do now and the order of turns. */
export function RoomCombat({ roomId }: { roomId: string }) {
  const c = useCombatText();
  const title = useCombatTitle();
  const combat = useCombat(roomId);
  if (!combat || combat.audience !== "public") return null;
  const mine = combat.combatants.filter((one) => one.mine);
  return (
    <div className="order-first flex flex-col gap-3 lg:col-span-2">
      {mine.map((one) =>
        one.needsInitiative ? (
          <Link
            key={one.id}
            to="/characters/$id"
            params={{ id: one.characterId! }}
            className="rounded-xl border-2 border-primary px-4 py-3 text-center font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {c("banner.initiativeSheet", { name: one.name })}
          </Link>
        ) : (
          <TurnNotice
            key={one.id}
            notice={noticeFor(combat, one.id)}
            {...(mine.length > 1 ? { name: one.name } : {})}
          />
        ),
      )}
      <RoomCard title={title(combat)}>
        <TurnOrder combat={combat} />
      </RoomCard>
    </div>
  );
}
