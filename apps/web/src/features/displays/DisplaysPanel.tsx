import { Button } from "@role-manager/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useDisplayText } from "../../i18n/displays";
import { api } from "../../lib/api";
import { queryClient } from "../../lib/queryClient";
import { roomDisplaysQuery, type RoomDisplay } from "./api";

/** The screens paired to a room, for its game master: who is there, and the way to cut one off. */
export function DisplaysPanel({ roomId }: { roomId: string }) {
  const { i18n } = useTranslation();
  const d = useDisplayText();
  const list = useQuery(roomDisplaysQuery(roomId));
  const revoke = useMutation({
    mutationFn: (id: string) =>
      api("DELETE", `/api/rooms/${roomId}/displays/${id}`),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["room", roomId, "displays"] }),
  });
  const date = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <section aria-labelledby="displays-h" className="flex flex-col gap-3">
      <h2 id="displays-h" className="text-xl font-semibold">
        {d("panel.title")}
      </h2>
      <p className="text-sm text-muted-foreground">{d("panel.help")}</p>
      <div>
        <Button asChild variant="outline">
          <Link to="/pair" search={{ code: undefined }}>
            {d("panel.pair")}
          </Link>
        </Button>
      </div>
      <p>
        <Link to="/ayuda/pantalla" className="underline">
          {d("panel.guideLink")}
        </Link>
      </p>
      {list.data?.length === 0 && <p>{d("panel.none")}</p>}
      <ul className="flex flex-col gap-2">
        {list.data?.map((screen: RoomDisplay) => (
          <li
            key={screen.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2"
          >
            <span className="flex flex-col text-sm">
              <strong>
                {screen.label}
                {screen.revoked && ` · ${d("panel.revoked")}`}
              </strong>
              <span>
                {d("panel.pairedOn", { date: date.format(screen.createdAt) })}
              </span>
              <span>
                {screen.lastSeenAt === null
                  ? d("panel.neverSeen")
                  : d("panel.lastSeen", {
                      date: date.format(screen.lastSeenAt),
                    })}
              </span>
            </span>
            {!screen.revoked && (
              <Button
                variant="outline"
                size="sm"
                disabled={revoke.isPending}
                aria-label={d("panel.revokeNamed", { name: screen.label })}
                onClick={() => revoke.mutate(screen.id)}
              >
                {d("panel.revoke")}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
