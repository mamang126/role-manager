import type { TrustProxy } from "../http";
import { can } from "@role-manager/core";
import {
  LastGmError,
  type InvitationsRepository,
  type RoomRecord,
  type RoomRole,
  type RoomsRepository,
  type UsersRepository,
} from "@role-manager/db";
import { Hono } from "hono";
import { z } from "zod";
import type { Auth } from "../auth";
import { requireUser, userActor } from "../http";
import type { RateLimiter } from "../rate-limit";
import type { RoomHub } from "../room-hub";
import { roomInvitationRoutes } from "./invitations";
import { allowed, roomAccess, type RoomEnv } from "./room-access";
import { SYSTEMS, systemIds } from "../systems";

export interface RoomsDeps {
  auth: Auth;
  users: UsersRepository;
  rooms: RoomsRepository;
  invitations: InvitationsRepository;
  /** To cut the live connection of a member who leaves or whose role changes. */
  hub: RoomHub;
  publicUrl: string;
  /** Limits attempts to open or accept an invitation, per client address. */
  invitationLimiter: RateLimiter;
  trustProxy: TrustProxy;
}

const roomInput = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500).default(""),
});
const createSchema = roomInput.extend({ systemId: z.enum(systemIds) });
const updateSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(500),
  })
  .partial()
  .refine((v) => v.name !== undefined || v.description !== undefined);
const transferSchema = z.object({ userId: z.string().min(1).max(100) });

const notFound = { error: "not_found" } as const;

function present(room: RoomRecord, role: RoomRole) {
  return {
    id: room.id,
    name: room.name,
    description: room.description,
    systemId: room.systemId,
    systemVersion: room.systemVersion,
    archived: room.archivedAt !== null,
    createdAt: room.createdAt,
    role,
  };
}

export function roomRoutes(deps: RoomsDeps) {
  const app = new Hono<RoomEnv>();
  const { rooms } = deps;

  app.use("*", requireUser(deps.auth, deps.users));

  app.get("/", async (c) => {
    const list = await rooms.listForUser(c.get("user").id);
    return c.json(list.map((r) => present(r, r.role)));
  });

  app.post("/", async (c) => {
    if (!can(userActor(c.get("user")), "room.create")) {
      return c.json({ error: "forbidden" }, 403);
    }
    const parsed = createSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const room = await rooms.create({
      ...parsed.data,
      systemVersion: SYSTEMS[parsed.data.systemId],
      createdBy: c.get("user").id,
    });
    return c.json(present(room, "gm"), 201);
  });

  const inRoom = new Hono<RoomEnv>();
  inRoom.use("*", roomAccess(rooms));

  inRoom.get("/", (c) => {
    if (!allowed(c, "room.view")) return c.json({ error: "forbidden" }, 403);
    return c.json(present(c.get("room"), c.get("role")));
  });

  inRoom.patch("/", async (c) => {
    if (!allowed(c, "room.update")) return c.json({ error: "forbidden" }, 403);
    if (c.get("room").archivedAt !== null) {
      return c.json({ error: "room_archived" }, 409);
    }
    const parsed = updateSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const room = await rooms.update(c.get("room").id, parsed.data);
    return room ? c.json(present(room, c.get("role"))) : c.json(notFound, 404);
  });

  inRoom.post("/archive", async (c) => {
    if (!allowed(c, "room.archive")) return c.json({ error: "forbidden" }, 403);
    const room = await rooms.archive(c.get("room").id);
    return room ? c.json(present(room, c.get("role"))) : c.json(notFound, 404);
  });

  inRoom.get("/members", async (c) => {
    if (!allowed(c, "room.members.list")) {
      return c.json({ error: "forbidden" }, 403);
    }
    return c.json(await rooms.listMembers(c.get("room").id));
  });

  inRoom.delete("/members/:userId", async (c) => {
    if (!allowed(c, "room.members.remove")) {
      return c.json({ error: "forbidden" }, 403);
    }
    try {
      const roomId = c.get("room").id;
      const userId = c.req.param("userId");
      const removed = await rooms.removeMember(roomId, userId);
      if (!removed) return c.json(notFound, 404);
      // Their open sockets on this room close now (4403), not at the next event.
      deps.hub.closeMember(roomId, userId, "removed_from_room");
      return c.json({ ok: true });
    } catch (error) {
      if (error instanceof LastGmError) {
        return c.json({ error: "last_gm" }, 409);
      }
      throw error;
    }
  });

  inRoom.post("/transfer-gm", async (c) => {
    if (!allowed(c, "room.gm.transfer")) {
      return c.json({ error: "forbidden" }, 403);
    }
    const parsed = transferSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const done = await rooms.transferGm(
      c.get("room").id,
      c.get("user").id,
      parsed.data.userId,
    );
    if (!done) return c.json({ error: "invalid_target" }, 400);
    // Both now see the board through another audience: they reconnect for a new view.
    const roomId = c.get("room").id;
    deps.hub.closeMember(roomId, c.get("user").id, "role_changed");
    deps.hub.closeMember(roomId, parsed.data.userId, "role_changed");
    return c.json({ ok: true });
  });

  inRoom.route("/invitations", roomInvitationRoutes(deps));

  app.route("/:roomId", inRoom);
  return app;
}
