import { buttonVariants } from "@role-manager/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { meQuery } from "../auth/session";
import { RoomCharacters } from "../characters/RoomCharacters";
import { RollHistory } from "../dice/RollHistory";
import { roomQuery } from "./api";
import { DisplaysPanel } from "../displays/DisplaysPanel";
import { InvitationsPanel } from "./InvitationsPanel";
import { MembersPanel } from "./MembersPanel";
import { PresencePanel } from "./PresencePanel";
import { SettingsPanel } from "./SettingsPanel";

export function RoomPage({ roomId }: { roomId: string }) {
  const { t } = useTranslation();
  const me = useQuery(meQuery).data;
  const result = useQuery(roomQuery(roomId));

  if (result.isPending) {
    return (
      <main id="main" className="mx-auto max-w-xl p-4 sm:p-6">
        <p role="status">{t("common.loading")}</p>
      </main>
    );
  }
  const room = result.data?.data;
  if (!room || !me) {
    // A room that does not exist and one you do not belong to look the same.
    return (
      <main
        id="main"
        className="mx-auto flex max-w-xl flex-col gap-3 p-4 sm:p-6"
      >
        <p role="alert">{t("common.notFound")}</p>
        <Link to="/rooms" className="underline">
          {t("common.back")}
        </Link>
      </main>
    );
  }
  const isGm = room.role === "gm";

  return (
    <main id="main" className="mx-auto flex max-w-xl flex-col gap-6 p-4 sm:p-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{room.name}</h1>
        <p className="text-sm text-muted-foreground">
          {t(`rooms.systemNames.${room.systemId as "dnd5e"}`)} ·{" "}
          {isGm ? t("rooms.roleGm") : t("rooms.rolePlayer")}
        </p>
        {room.description && <p>{room.description}</p>}
        {room.archived && <p role="status">{t("rooms.archivedNotice")}</p>}
      </header>
      {isGm && (
        <Link
          to="/rooms/$roomId/board"
          params={{ roomId: room.id }}
          className={buttonVariants()}
        >
          {t("rooms.openBoard")}
        </Link>
      )}
      <RoomCharacters roomId={room.id} />
      <RollHistory roomId={room.id} isGm={isGm} />
      <PresencePanel roomId={room.id} myId={me.id} isGm={isGm} />
      <MembersPanel roomId={room.id} myId={me.id} isGm={isGm} />
      {isGm && <InvitationsPanel roomId={room.id} archived={room.archived} />}
      {isGm && <DisplaysPanel roomId={room.id} />}
      {isGm && <SettingsPanel room={room} />}
    </main>
  );
}
