import type { PresenceChangedMessage } from "@role-manager/protocol";
import { useState } from "react";
import { useRoomEvents } from "./useRoomEvents";

export interface PresenceRows {
  people: { key: string; name: string; role: "gm" | "player"; isMe: boolean }[];
  displays: { key: string; label: string; connected: boolean }[];
}

const collator = new Intl.Collator("es", { sensitivity: "base" });

/**
 * What the presence block lists: the game master first, then by name, and the screens by
 * label. Screens are shown only to a game master, whatever the message holds (the server
 * sends them to no one else; this is a second lock, not the first).
 */
export function presenceRows(
  message: PresenceChangedMessage,
  myId: string,
  isGm: boolean,
): PresenceRows {
  const people = message.people
    .map((p) => ({
      key: p.userId,
      name: p.name,
      role: p.role,
      isMe: p.userId === myId,
    }))
    .sort(
      (a, b) =>
        Number(b.role === "gm") - Number(a.role === "gm") ||
        collator.compare(a.name, b.name),
    );
  const displays = isGm
    ? (message.displays ?? [])
        .map((d) => ({
          key: d.displayId,
          label: d.label,
          connected: d.connected,
        }))
        .sort((a, b) => collator.compare(a.label, b.label))
    : [];
  return { people, displays };
}

/** The presence of a room as the server last said it; undefined until it does. */
export function usePresence(roomId: string) {
  const [message, setMessage] = useState<PresenceChangedMessage>();
  useRoomEvents(
    roomId,
    (event) => {
      if (event.type === "presence.changed" && event.roomId === roomId) {
        setMessage(event);
      }
    },
    () => undefined,
  );
  return message;
}
