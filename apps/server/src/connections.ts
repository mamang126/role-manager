import { CLOSE_CODES } from "@role-manager/protocol";

/** What the registry needs from a WebSocket. */
export interface Closable {
  close(code?: number, reason?: string): void;
  send?(data: string): unknown;
}

/** Who holds a socket: a signed-in user through one session, or a paired display. */
export type SocketHolder =
  | { kind: "user"; userId: string; sessionId: string }
  | { kind: "display"; displayId: string; roomId: string };

/**
 * Open sockets, game and display, so the server can cut them: a deactivated account
 * (F1-10), a closed session (only the sockets of that session), a revoked display.
 * Cutting a member out of a room is the room hub's job: it knows which room each socket watches.
 */
export interface ConnectionRegistry {
  /** Registers a socket. Returns the function that forgets it again. */
  add(socket: Closable, holder: SocketHolder): () => void;
  /** Closes every socket of the user, whatever the session. Returns how many there were. */
  closeUser(userId: string, reason?: string, code?: number): number;
  /** Closes the sockets opened with that session, and no other. */
  closeSession(sessionId: string, reason?: string): number;
  /** Closes the sockets of a display (F4-11 calls it when revoking). */
  closeDisplay(displayId: string, reason?: string): number;
  count(userId: string): number;
  /** Sends `data` to every display socket of `roomId`. */
  notifyDisplays(roomId: string, data: string): void;
  /** The displays with an open socket on `roomId`, each once (F4-13 presence). */
  connectedDisplays(roomId: string): Set<string>;
}

function closeAll(sockets: Closable[], code: number, reason: string) {
  for (const socket of sockets) {
    try {
      socket.close(code, reason);
    } catch {
      // Already closing: nothing to do.
    }
  }
  return sockets.length;
}

export function createConnectionRegistry(): ConnectionRegistry {
  const holders = new Map<Closable, SocketHolder>();
  const where = (match: (holder: SocketHolder) => boolean) =>
    [...holders].filter(([, h]) => match(h)).map(([socket]) => socket);
  const take = (sockets: Closable[]) => {
    for (const socket of sockets) holders.delete(socket);
    return sockets;
  };
  return {
    add(socket, holder) {
      holders.set(socket, holder);
      return () => {
        holders.delete(socket);
      };
    },
    closeUser(
      userId,
      reason = "account_disabled",
      code = CLOSE_CODES.forbidden,
    ) {
      const sockets = take(
        where((h) => h.kind === "user" && h.userId === userId),
      );
      return closeAll(sockets, code, reason);
    },
    closeSession(sessionId, reason = "signed_out") {
      const sockets = take(
        where((h) => h.kind === "user" && h.sessionId === sessionId),
      );
      return closeAll(sockets, CLOSE_CODES.sessionEnded, reason);
    },
    closeDisplay(displayId, reason = "display_revoked") {
      const sockets = take(
        where((h) => h.kind === "display" && h.displayId === displayId),
      );
      return closeAll(sockets, CLOSE_CODES.forbidden, reason);
    },
    notifyDisplays(roomId, data) {
      for (const socket of where(
        (h) => h.kind === "display" && h.roomId === roomId,
      )) {
        try {
          socket.send?.(data);
        } catch {
          // Already closing: it misses this one.
        }
      }
    },
    connectedDisplays(roomId) {
      const ids = new Set<string>();
      for (const holder of holders.values()) {
        if (holder.kind === "display" && holder.roomId === roomId) {
          ids.add(holder.displayId);
        }
      }
      return ids;
    },
    count: (userId) =>
      where((h) => h.kind === "user" && h.userId === userId).length,
  };
}
