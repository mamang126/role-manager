import { Monitor } from "lucide-react";
import { useTranslation } from "react-i18next";
import { usePresenceText } from "../../i18n/presence";
import { useRoomText } from "../../i18n/room";
import { presenceRows, usePresence } from "./presence";

const chip =
  "inline-flex min-h-9 items-center gap-2 rounded-full bg-secondary px-3 text-sm text-secondary-foreground";

/**
 * Who is connected to the room now (F4-13), as chips, and for the game master the paired
 * screens. The lists are in a polite live region: a screen reader hears who comes and goes
 * without being interrupted. Role and state are words, not only color.
 */
export function PresenceChips({
  roomId,
  myId,
  isGm,
}: {
  roomId: string;
  myId: string;
  isGm: boolean;
}) {
  const { t } = useTranslation();
  const p = usePresenceText();
  const r = useRoomText();
  const message = usePresence(roomId);
  const rows = message ? presenceRows(message, myId, isGm) : undefined;

  return (
    <section aria-labelledby="presence-h" className="flex flex-col gap-3">
      <h2 id="presence-h" className="text-base font-semibold">
        {r("tableNow")}
      </h2>
      <div aria-live="polite" className="flex flex-col gap-2">
        {!rows ? (
          <p className="text-sm text-muted-foreground">{p("connecting")}</p>
        ) : rows.people.length === 0 ? (
          <p>{p("nobody")}</p>
        ) : (
          <ul aria-label={p("peopleTitle")} className="flex flex-wrap gap-2">
            {rows.people.map((person) => (
              <li key={person.key} className={chip}>
                <span className="font-medium">
                  {person.name}
                  {person.isMe && ` ${t("rooms.memberYou")}`}
                </span>
                <span className="text-muted-foreground">
                  {" · "}
                  {person.role === "gm"
                    ? t("rooms.roleGm")
                    : t("rooms.rolePlayer")}
                </span>
              </li>
            ))}
          </ul>
        )}
        {isGm && rows && (
          <>
            <h3 className="sr-only">{p("screensTitle")}</h3>
            {rows.displays.length === 0 ? (
              <p className="text-sm text-muted-foreground">{p("noScreens")}</p>
            ) : (
              <ul
                aria-label={p("screensTitle")}
                className="flex flex-wrap gap-2"
              >
                {rows.displays.map((d) => (
                  <li key={d.key} className={chip}>
                    <Monitor aria-hidden="true" className="size-4" />
                    <span className="font-medium">{d.label}</span>
                    <span className="text-muted-foreground">
                      {" · "}
                      {d.connected ? p("screenOnline") : p("screenOffline")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  );
}
