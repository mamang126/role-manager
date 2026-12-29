import { can, type RoomAction } from "@role-manager/core";
import type { RoomRecord, RoomRole, RoomsRepository } from "@role-manager/db";
import type { Context, MiddlewareHandler } from "hono";
import { userActor, type Env } from "../http";

/** `Env` plus the room the URL points at and the caller's role in it. */
export interface RoomEnv extends Env {
  Variables: Env["Variables"] & { room: RoomRecord; role: RoomRole };
}

/**
 * Loads `:roomId` and the caller's role. Anyone who is not a member gets 404, exactly as
 * if the room did not exist: administrators included (D-28), and no way to probe IDs.
 * Needs `requireUser` before it.
 */
export function roomAccess(rooms: RoomsRepository): MiddlewareHandler<RoomEnv> {
  return async (c, next) => {
    const roomId = c.req.param("roomId") ?? "";
    const room = await rooms.get(roomId);
    const role = room
      ? await rooms.getMemberRole(room.id, c.get("user").id)
      : undefined;
    if (!room || !role) return c.json({ error: "not_found" }, 404);
    c.set("room", room);
    c.set("role", role);
    await next();
  };
}

/** True if the caller may do `action` in the current room; otherwise the handler answers 403. */
export function allowed(c: Context<RoomEnv>, action: RoomAction): boolean {
  return can(userActor(c.get("user")), action, {
    roomId: c.get("room").id,
    memberRole: c.get("role"),
  });
}
