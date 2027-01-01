import { Button } from "@role-manager/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Map, Settings, Users } from "lucide-react";
import { useEffect } from "react";
import { useRoomText } from "../../i18n/room";
import { DisplaysPanel } from "../displays/DisplaysPanel";
import { roomDisplaysQuery } from "../displays/api";
import { invitationsQuery, type Room } from "./api";
import { InvitationsPanel } from "./InvitationsPanel";
import { MembersPanel } from "./MembersPanel";
import { RoomCard } from "./RoomCard";
import { SettingsPanel } from "./SettingsPanel";

/**
 * «Preparar la mesa», for the game master: the steps before playing, each with its state when
 * the web already knows it (an active invitation, a paired screen). The first scene is made
 * on the board, so its step only leads there.
 */
export function PrepareTab({ room, myId }: { room: Room; myId: string }) {
  const r = useRoomText();
  const invitations = useQuery(invitationsQuery(room.id)).data;
  const displays = useQuery(roomDisplaysQuery(room.id)).data;
  const activeInvitations =
    invitations?.filter((i) => i.status === "active").length ?? 0;
  const screens = displays?.filter((d) => !d.revoked).length ?? 0;

  // «Invitar» in the header comes here with #invitar: bring that step into view.
  useEffect(() => {
    if (window.location.hash !== "#invitar") return;
    const step = document.getElementById("invitar");
    step?.scrollIntoView({ block: "start" });
    step?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }, []);

  return (
    <div className="flex flex-col gap-4">
      <RoomCard
        id="invitar"
        step={1}
        status={activeInvitations > 0 ? "done" : "todo"}
        title={r("inviteTitle")}
        description={`${r("inviteHelp")} ${
          activeInvitations > 0 ? r("inviteDone") : r("inviteTodo")
        }`}
      >
        <InvitationsPanel roomId={room.id} archived={room.archived} />
      </RoomCard>
      <RoomCard
        step={2}
        status={screens > 0 ? "done" : "todo"}
        title={r("screensTitle")}
        description={`${r("screensHelp")} ${
          screens > 0 ? r("screensDone", { count: screens }) : r("screensTodo")
        }`}
      >
        <DisplaysPanel roomId={room.id} />
      </RoomCard>
      <RoomCard icon={Map} title={r("sceneTitle")} description={r("sceneHelp")}>
        <div>
          <Button asChild variant="outline" className="h-11">
            <Link to="/rooms/$roomId/board" params={{ roomId: room.id }}>
              {r("sceneAction")}
            </Link>
          </Button>
        </div>
      </RoomCard>
      <RoomCard
        icon={Users}
        title={r("membersTitle")}
        description={r("membersHelp")}
      >
        <MembersPanel roomId={room.id} myId={myId} isGm />
      </RoomCard>
      <RoomCard
        icon={Settings}
        title={r("settingsTitle")}
        description={r("settingsHelp")}
      >
        <SettingsPanel room={room} />
      </RoomCard>
    </div>
  );
}
