import { Button } from "@role-manager/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { roomsQuery } from "./api";

export function RoomsList() {
  const { t } = useTranslation();
  const { data: rooms, isPending } = useQuery(roomsQuery);

  return (
    <main id="main" className="mx-auto flex max-w-xl flex-col gap-4 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t("rooms.title")}</h1>
        <Button asChild>
          <Link to="/rooms/new">{t("rooms.new")}</Link>
        </Button>
      </div>
      {isPending && <p role="status">{t("common.loading")}</p>}
      {rooms?.length === 0 && <p>{t("rooms.empty")}</p>}
      <ul className="flex flex-col gap-3">
        {rooms?.map((room) => (
          <li key={room.id}>
            <Link
              to="/rooms/$roomId"
              params={{ roomId: room.id }}
              className="flex min-h-16 flex-col gap-1 rounded-md border border-border p-4 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="text-lg font-semibold">{room.name}</span>
              <span className="text-sm text-muted-foreground">
                {room.role === "gm" ? t("rooms.roleGm") : t("rooms.rolePlayer")}
                {room.archived && ` · ${t("rooms.archivedBadge")}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
