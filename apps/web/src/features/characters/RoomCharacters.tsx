import { Button } from "@role-manager/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormError, inputClass } from "../../components/Field";
import { api } from "../../lib/api";
import { errorText } from "../../lib/errors";
import { queryClient } from "../../lib/queryClient";
import { useRoomEvents } from "../rooms/useRoomEvents";
import { myCharactersQuery, portraitIcons, roomCharactersQuery } from "./api";

/** The sheets at the table, kept up to date while the room is open. */
export function RoomCharacters({
  roomId,
  newTab,
}: {
  roomId: string;
  /** Sheets open in another browser tab. */
  newTab?: boolean;
}) {
  const { t } = useTranslation();
  const list = useQuery(roomCharactersQuery(roomId)).data;
  const mine = useQuery(myCharactersQuery).data;
  const [chosen, setChosen] = useState("");
  const [error, setError] = useState<string>();

  const refresh = () =>
    void queryClient.invalidateQueries({
      queryKey: roomCharactersQuery(roomId).queryKey,
    });
  useRoomEvents(
    roomId,
    (event) => {
      if (event.type === "character.changed") refresh();
    },
    refresh,
  );

  const outside = mine?.filter((c) => c.roomId !== roomId) ?? [];

  async function bring() {
    const character = outside.find((c) => c.id === chosen);
    if (!character) return;
    setError(undefined);
    const result = await api("PUT", `/api/characters/${chosen}/room`, {
      revision: character.revision,
      roomId,
    });
    if (!result.ok) setError(errorText(t, result));
    setChosen("");
    await queryClient.invalidateQueries({ queryKey: ["characters"] });
    refresh();
  }

  return (
    <section className="flex flex-col gap-3" aria-labelledby="room-characters">
      <h2 id="room-characters" className="text-lg font-semibold">
        {t("characters.room.title")}
      </h2>
      {list?.length === 0 && <p>{t("characters.room.empty")}</p>}
      <ul className="flex flex-col gap-3">
        {list?.map((c) => {
          // The number only for whoever the server gives it to; the others get the state.
          const hp = c.access === "full" ? c.hitPoints : undefined;
          const ratio = hp && hp.max > 0 ? hp.current / hp.max : 0;
          return (
            <li key={c.id} className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary text-2xl"
              >
                {portraitIcons[c.portrait]}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex items-baseline justify-between gap-2">
                  {c.access === "full" ? (
                    <Link
                      to="/characters/$id"
                      params={{ id: c.id }}
                      target={newTab ? "_blank" : undefined}
                      className="min-w-0 truncate font-semibold underline"
                    >
                      {c.name || t("characters.untitled")}
                    </Link>
                  ) : (
                    <span className="min-w-0 truncate font-semibold">
                      {c.name}
                    </span>
                  )}
                  {hp && (
                    <span className="shrink-0 text-sm tabular-nums">
                      <span className="sr-only">
                        {t("characters.play.current", hp)}
                      </span>
                      <span aria-hidden="true">
                        {hp.current} / {hp.max}
                      </span>
                    </span>
                  )}
                </span>
                {hp && (
                  <span
                    aria-hidden="true"
                    className="h-2 overflow-hidden rounded-full bg-secondary"
                  >
                    <span
                      className={`block h-full rounded-full ${ratio > 0.5 ? "bg-success" : "bg-danger"}`}
                      style={{
                        width: `${Math.round(Math.min(1, ratio) * 100)}%`,
                      }}
                    />
                  </span>
                )}
                <span className="text-sm text-muted-foreground">
                  {[
                    c.className,
                    c.access === "full" && c.status === "draft"
                      ? t("characters.draft")
                      : undefined,
                    c.health ? t(`characters.health.${c.health}`) : undefined,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      {outside.length > 0 && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-sm font-medium">
            {t("characters.room.bring")}
            <select
              className={inputClass}
              value={chosen}
              onChange={(e) => setChosen(e.target.value)}
            >
              <option value="">—</option>
              {outside.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name || t("characters.untitled")}
                </option>
              ))}
            </select>
          </label>
          <Button
            variant="outline"
            disabled={!chosen}
            onClick={() => void bring()}
          >
            {t("characters.room.bringButton")}
          </Button>
          <FormError message={error} />
        </div>
      )}
    </section>
  );
}
