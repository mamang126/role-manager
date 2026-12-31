import type { DisplaysRepository, RoomsRepository } from "@role-manager/db";
import type { PresenceChangedMessage } from "@role-manager/protocol";
import type { ConnectionRegistry } from "./connections";
import type { RoomHub } from "./room-hub";

/*
 * Who is connected to each room now (F4-13). Nothing is stored: it is read from the sockets
 * the server already tracks. People are the room's members with at least one socket
 * subscribed to it (many tabs are one person); screens are the room's paired displays
 * with an open `/ws/display` socket. What goes out is only visible names, roles and screen
 * labels. A screen never receives it, because it is sent through the game sockets only.
 */

/** Presence of a room goes out at most this often; changes in between go out together. */
export const PRESENCE_MIN_INTERVAL_MS = 1000;

export interface PresenceDeps {
  hub: RoomHub;
  connections: ConnectionRegistry;
  rooms: RoomsRepository;
  displays: DisplaysRepository;
  /** Overrides, for tests. */
  minIntervalMs?: number;
  now?: () => number;
}

export interface Presence {
  /** Something may have changed in `roomId`: send it out, grouped with other changes. */
  changed(roomId: string): void;
  /** The presence of the room as a member of that role may see it. */
  view(roomId: string, role: "gm" | "player"): Promise<PresenceChangedMessage>;
  /** Cancels what is waiting and sends nothing more (the server is stopping). */
  stop(): void;
}

const collator = new Intl.Collator("es", { sensitivity: "base" });

export function createPresence(deps: PresenceDeps): Presence {
  const interval = deps.minIntervalMs ?? PRESENCE_MIN_INTERVAL_MS;
  const now = deps.now ?? Date.now;
  const rooms = new Map<
    string,
    { last: number; timer: ReturnType<typeof setTimeout> | undefined }
  >();

  async function view(roomId: string, role: "gm" | "player") {
    const watching = deps.hub.watchers(roomId);
    const members = await deps.rooms.listMembers(roomId);
    const people = members
      .filter((m) => watching.has(m.userId))
      .map((m) => ({ userId: m.userId, name: m.name, role: m.role }))
      // The game master first, then by name.
      .sort(
        (a, b) =>
          Number(b.role === "gm") - Number(a.role === "gm") ||
          collator.compare(a.name, b.name),
      );
    const message: PresenceChangedMessage = {
      type: "presence.changed",
      roomId,
      people,
    };
    if (role === "gm") {
      const connected = deps.connections.connectedDisplays(roomId);
      message.displays = (await deps.displays.listByRoom(roomId))
        .filter((d) => d.revokedAt === null)
        .map((d) => ({
          displayId: d.id,
          label: d.label,
          connected: connected.has(d.id),
        }))
        .sort((a, b) => collator.compare(a.label, b.label));
    }
    return message;
  }

  let stopped = false;

  async function flush(roomId: string) {
    if (stopped) return;
    try {
      const [gm, player] = await Promise.all([
        view(roomId, "gm"),
        view(roomId, "player"),
      ]);
      await deps.hub.publish(gm, (_userId, role) => role === "gm");
      await deps.hub.publish(player, (_userId, role) => role !== "gm");
    } catch (error) {
      if (!stopped) console.error("presence: could not be sent", error);
    }
  }

  return {
    view,
    changed(roomId) {
      if (stopped) return;
      let state = rooms.get(roomId);
      if (!state) {
        state = { last: Number.NEGATIVE_INFINITY, timer: undefined };
        rooms.set(roomId, state);
      }
      if (state.timer) return;
      const wait = state.last + interval - now();
      const run = () => {
        const current = rooms.get(roomId);
        if (current) {
          current.last = now();
          current.timer = undefined;
        }
        void flush(roomId);
      };
      if (wait <= 0) run();
      else state.timer = setTimeout(run, wait);
    },
    stop() {
      stopped = true;
      for (const state of rooms.values()) clearTimeout(state.timer);
      rooms.clear();
    },
  };
}
