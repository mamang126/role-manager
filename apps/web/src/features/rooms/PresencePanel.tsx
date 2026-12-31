import { useTranslation } from "react-i18next";
import { usePresenceText } from "../../i18n/presence";
import { presenceRows, usePresence } from "./presence";

/**
 * Who is connected to the room now (F4-13), and for the game master the paired screens. The
 * lists are in a polite live region: a screen reader hears who comes and goes without being
 * interrupted. Role and state are words, not only color.
 */
export function PresencePanel({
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
  const message = usePresence(roomId);
  const rows = message ? presenceRows(message, myId, isGm) : undefined;

  return (
    <section aria-labelledby="presence-h" className="flex flex-col gap-3">
      <h2 id="presence-h" className="text-xl font-semibold">
        {p("peopleTitle")}
      </h2>
      <div aria-live="polite" className="flex flex-col gap-2">
        {!rows ? (
          <p className="text-sm text-muted-foreground">{p("connecting")}</p>
        ) : rows.people.length === 0 ? (
          <p>{p("nobody")}</p>
        ) : (
          <ul aria-labelledby="presence-h" className="flex flex-col gap-1">
            {rows.people.map((p) => (
              <li
                key={p.key}
                className="rounded-md border border-border px-3 py-2"
              >
                <span className="font-medium">{p.name}</span>
                {p.isMe && <> {t("rooms.memberYou")}</>}
                <span className="text-sm text-muted-foreground">
                  {" · "}
                  {p.role === "gm" ? t("rooms.roleGm") : t("rooms.rolePlayer")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {isGm && (
        <>
          <h2 id="screens-h" className="text-xl font-semibold">
            {p("screensTitle")}
          </h2>
          <div aria-live="polite" className="flex flex-col gap-2">
            {rows &&
              (rows.displays.length === 0 ? (
                <p>{p("noScreens")}</p>
              ) : (
                <ul aria-labelledby="screens-h" className="flex flex-col gap-1">
                  {rows.displays.map((d) => (
                    <li
                      key={d.key}
                      className="rounded-md border border-border px-3 py-2"
                    >
                      <span className="font-medium">{d.label}</span>
                      <span className="text-sm text-muted-foreground">
                        {" · "}
                        {d.connected ? p("screenOnline") : p("screenOffline")}
                      </span>
                    </li>
                  ))}
                </ul>
              ))}
          </div>
        </>
      )}
    </section>
  );
}
