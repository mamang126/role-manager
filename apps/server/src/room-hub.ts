import type { RoomRole, RoomsRepository } from "@role-manager/db";
import type { RoomEvent } from "@role-manager/protocol";

/*
 * Who is watching each room over the game socket. Events only say that something changed:
 * the browser then asks for it over HTTP, where it is filtered by audience. Even so, an
 * event goes only to those who may see the thing, checked when it is sent.
 */

export interface HubSocket {
  send(data: string): unknown;
}

export interface RoomHub {
  subscribe(socket: HubSocket, userId: string, roomId: string): void;
  unsubscribe(socket: HubSocket): void;
  /** `audience` narrows the members that receive it. */
  publish(
    event: RoomEvent,
    audience?: (userId: string, role: RoomRole) => boolean,
  ): Promise<void>;
}

export function createRoomHub(rooms: RoomsRepository): RoomHub {
  // One room per socket: a page shows one table at a time.
  const sockets = new Map<HubSocket, { userId: string; roomId: string }>();
  return {
    subscribe(socket, userId, roomId) {
      sockets.set(socket, { userId, roomId });
    },
    unsubscribe(socket) {
      sockets.delete(socket);
    },
    async publish(event, audience) {
      const text = JSON.stringify(event);
      for (const [socket, { userId, roomId }] of [...sockets]) {
        if (roomId !== event.roomId) continue;
        // Asked again each time: a member can be expelled while connected.
        const role = await rooms.getMemberRole(roomId, userId);
        if (!role || (audience && !audience(userId, role))) continue;
        try {
          socket.send(text);
        } catch {
          sockets.delete(socket);
        }
      }
    },
  };
}
