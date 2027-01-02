import { RoomCharacters } from "../characters/RoomCharacters";
import { RoomCombat } from "../combat/RoomCombat";
import { RollLauncher } from "../dice/RollLauncher";
import { RollList } from "../dice/RollList";
import { useRoomText } from "../../i18n/room";
import { useTranslation } from "react-i18next";
import { MembersPanel } from "./MembersPanel";
import { PresenceChips } from "./PresenceChips";
import { RoomCard } from "./RoomCard";

/**
 * «Jugar»: what happens at the table. On a phone the dice come first, so a throw needs no
 * scrolling; on a desktop the characters are on the left and the dice and their history on
 * the right. The live subscriptions (characters, rolls, presence) belong to this tab, which
 * the room page keeps mounted while the game master looks at the other one.
 */
export function PlayTab({
  roomId,
  myId,
  isGm,
}: {
  roomId: string;
  myId: string;
  isGm: boolean;
}) {
  const { t } = useTranslation();
  const r = useRoomText();
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-6">
      {!isGm && <RoomCombat roomId={roomId} />}
      <div className="order-1 lg:col-start-2 lg:row-start-1">
        <RoomCard title={r("diceTitle")}>
          <RollLauncher roomId={roomId} isGm={isGm} />
        </RoomCard>
      </div>
      <div className="order-2 flex flex-col gap-4 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:gap-6">
        <div className="rounded-xl bg-card p-4 sm:p-5">
          <RoomCharacters roomId={roomId} />
        </div>
        <div className="rounded-xl bg-card p-4 sm:p-5">
          <PresenceChips roomId={roomId} myId={myId} isGm={isGm} />
        </div>
        {!isGm && (
          <RoomCard title={t("rooms.members")}>
            <MembersPanel roomId={roomId} myId={myId} isGm={false} />
          </RoomCard>
        )}
      </div>
      <div className="order-3 lg:col-start-2 lg:row-start-2">
        <RoomCard title={t("dice.history")}>
          <RollList roomId={roomId} isGm={isGm} />
        </RoomCard>
      </div>
    </div>
  );
}
