import { can, type RoomAction } from "@role-manager/core";
import {
  LastGmError,
  type RoomRecord,
  type RoomRole,
  type RoomsRepository,
  type UsersRepository,
} from "@role-manager/db";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { z } from "zod";
import type { Auth } from "../auth";
import { requireUser, userActor, type Env } from "../http";
import { SYSTEMS, systemIds } from "../systems";

export interface RoomsDeps {
  auth: Auth;
  users: UsersRepository;
  rooms: RoomsRepository;
}

/** `Env` plus the room the URL points at and the caller's role in it. */
export interface RoomEnv extends Env {
  Variables: Env["Variables"] & { room: RoomRecord; role: RoomRole };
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

/**
 * Loads `:roomId` and the caller's role. Anyone who is not a member gets 404, exactly as
 * if the room did not exist: administrators included (D-28), and no way to probe IDs.
 */
export function roomAccess(deps: RoomsDeps): MiddlewareHandler<RoomEnv> {
  return async (c, next) => {
    const roomId = c.req.param("roomId") ?? "";
    const room = await deps.rooms.get(roomId);
    const role = room
      ? await deps.rooms.getMemberRole(room.id, c.get("user").id)
      : undefined;
    if (!room || !role) return c.json(notFound, 404);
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
  inRoom.use("*", roomAccess(deps));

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
      const removed = await rooms.removeMember(
        c.get("room").id,
        c.req.param("userId"),
      );
      return removed ? c.json({ ok: true }) : c.json(notFound, 404);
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
    return done
      ? c.json({ ok: true })
      : c.json({ error: "invalid_target" }, 400);
  });

  app.route("/:roomId", inRoom);
  return app;
}
