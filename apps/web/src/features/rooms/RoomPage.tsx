import { Button } from "@role-manager/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Link2, Map } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useRoomText } from "../../i18n/room";
import { meQuery } from "../auth/session";
import { roomQuery } from "./api";
import { PlayTab } from "./PlayTab";
import { PrepareTab } from "./PrepareTab";
import { RoomTabs, panelId, tabId, type RoomTab } from "./RoomTabs";

export function RoomPage({
  roomId,
  tab,
}: {
  roomId: string;
  /** The tab asked for in the address; only the game master has more than one. */
  tab?: "preparar";
}) {
  const { t } = useTranslation();
  const r = useRoomText();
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
  // A player never has tabs: whatever the address says, they get the table.
  const current: RoomTab = isGm && tab === "preparar" ? "preparar" : "jugar";

  return (
    <main
      id="main"
      className="mx-auto flex max-w-5xl flex-col gap-5 p-4 sm:p-6"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-3xl font-bold">{room.name}</h1>
          <p className="text-sm text-muted-foreground">
            {t(`rooms.systemNames.${room.systemId as "dnd5e"}`)} ·{" "}
            {isGm ? t("rooms.roleGm") : t("rooms.rolePlayer")}
          </p>
          {room.description && <p>{room.description}</p>}
          {room.archived && <p role="status">{t("rooms.archivedNotice")}</p>}
        </div>
        {isGm && (
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" className="h-11 px-4">
              <Link
                to="/rooms/$roomId"
                params={{ roomId: room.id }}
                search={{ tab: "preparar" }}
                hash="invitar"
              >
                <Link2 aria-hidden="true" className="size-4" />
                {r("invite")}
              </Link>
            </Button>
            <Button asChild className="h-11 px-4">
              <Link to="/rooms/$roomId/board" params={{ roomId: room.id }}>
                <Map aria-hidden="true" className="size-4" />
                {t("rooms.openBoard")}
              </Link>
            </Button>
          </div>
        )}
      </header>
      {isGm && <RoomTabs roomId={room.id} current={current} />}
      {/* «Jugar» stays mounted under the other tab: its live subscriptions do not restart. */}
      <div
        id={panelId("jugar")}
        role={isGm ? "tabpanel" : undefined}
        aria-labelledby={isGm ? tabId("jugar") : undefined}
        hidden={current !== "jugar"}
      >
        <PlayTab roomId={room.id} myId={me.id} isGm={isGm} />
      </div>
      {isGm && current === "preparar" && (
        <div
          id={panelId("preparar")}
          role="tabpanel"
          aria-labelledby={tabId("preparar")}
        >
          <PrepareTab room={room} myId={me.id} />
        </div>
      )}
    </main>
  );
}
