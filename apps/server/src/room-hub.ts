import type { RoomRole, RoomsRepository } from "@role-manager/db";
import { CLOSE_CODES, type RoomEvent } from "@role-manager/protocol";

/*
 * Who is watching each room over the game socket. Events only say that something changed:
 * the browser then asks for it over HTTP, where it is filtered by audience. Even so, an
 * event goes only to those who may see the thing, checked when it is sent.
 */

export interface HubSocket {
  send(data: string): unknown;
  close?(code?: number, reason?: string): void;
}

export interface RoomHubOptions {
  /**
   * Whether the socket may still receive anything: its session is alive. A socket that
   * fails it is skipped (whoever answers false closes it).
   */
  alive?: (socket: HubSocket) => Promise<boolean>;
}

export interface RoomHub {
  subscribe(socket: HubSocket, userId: string, roomId: string): void;
  unsubscribe(socket: HubSocket): void;
  /** The room and user a socket watches, if any. */
  watching(socket: HubSocket): { userId: string; roomId: string } | undefined;
  /**
   * Closes the sockets of `userId` that watch `roomId` (removed from the room, or their
   * role changed). Sockets on other rooms stay open. Returns how many were closed.
   */
  closeMember(roomId: string, userId: string, reason: string): number;
  /** `audience` narrows the members that receive it. */
  publish(
    event: RoomEvent,
    audience?: (userId: string, role: RoomRole) => boolean,
  ): Promise<void>;
}

export function createRoomHub(
  rooms: RoomsRepository,
  options: RoomHubOptions = {},
): RoomHub {
  // One room per socket: a page shows one table at a time.
  const sockets = new Map<HubSocket, { userId: string; roomId: string }>();
  return {
    subscribe(socket, userId, roomId) {
      sockets.set(socket, { userId, roomId });
    },
    unsubscribe(socket) {
      sockets.delete(socket);
    },
    watching: (socket) => sockets.get(socket),
    closeMember(roomId, userId, reason) {
      let closed = 0;
      for (const [socket, entry] of [...sockets]) {
        if (entry.roomId !== roomId || entry.userId !== userId) continue;
        sockets.delete(socket);
        closed += 1;
        try {
          socket.close?.(CLOSE_CODES.forbidden, reason);
        } catch {
          // Already closing.
        }
      }
      return closed;
    },
    async publish(event, audience) {
      const text = JSON.stringify(event);
      for (const [socket, { userId, roomId }] of [...sockets]) {
        if (roomId !== event.roomId) continue;
        // Asked again each time: a member can be expelled while connected.
        const role = await rooms.getMemberRole(roomId, userId);
        if (!role || (audience && !audience(userId, role))) continue;
        if (options.alive && !(await options.alive(socket))) {
          sockets.delete(socket);
          continue;
        }
        try {
          socket.send(text);
        } catch {
          sockets.delete(socket);
        }
      }
    },
  };
}
