import type { InvitationRecord } from "@role-manager/db";
import { Hono } from "hono";
import { z } from "zod";
import { limitByIp, requireUser, type Env } from "../http";
import { allowed, type RoomEnv } from "./room-access";
import type { RoomsDeps } from "./rooms";

const HOUR = 3_600_000;

const createSchema = z.object({
  /** Hours the link stays valid: from one hour to 30 days. */
  expiresInHours: z.number().int().min(1).max(720).default(168),
  maxUses: z.number().int().min(1).max(100).default(10),
});

type InvitationStatus = "active" | "expired" | "revoked" | "exhausted";

function statusOf(inv: InvitationRecord, now: number): InvitationStatus {
  if (inv.revokedAt !== null) return "revoked";
  if (inv.expiresAt <= now) return "expired";
  if (inv.uses >= inv.maxUses) return "exhausted";
  return "active";
}

/** Never includes the token nor its hash. */
function present(inv: InvitationRecord, now = Date.now()) {
  return {
    id: inv.id,
    createdAt: inv.createdAt,
    expiresAt: inv.expiresAt,
    maxUses: inv.maxUses,
    uses: inv.uses,
    status: statusOf(inv, now),
  };
}

/** `/api/rooms/:roomId/invitations`: the GM manages the room's links. */
export function roomInvitationRoutes(deps: RoomsDeps) {
  const app = new Hono<RoomEnv>();
  const { invitations } = deps;

  app.post("/", async (c) => {
    if (!allowed(c, "room.invitations.manage")) {
      return c.json({ error: "forbidden" }, 403);
    }
    if (c.get("room").archivedAt !== null) {
      return c.json({ error: "room_archived" }, 409);
    }
    const body = (await c.req.json().catch(() => ({}))) ?? {};
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const { invitation, token } = await invitations.create({
      roomId: c.get("room").id,
      createdBy: c.get("user").id,
      expiresAt: Date.now() + parsed.data.expiresInHours * HOUR,
      maxUses: parsed.data.maxUses,
    });
    // The only time the token leaves the server. The full link is built here because only
    // the server knows PUBLIC_URL.
    return c.json(
      { ...present(invitation), url: `${deps.publicUrl}/invite/${token}` },
      201,
    );
  });

  app.get("/", async (c) => {
    if (!allowed(c, "room.invitations.manage")) {
      return c.json({ error: "forbidden" }, 403);
    }
    const now = Date.now();
    const list = await invitations.listForRoom(c.get("room").id);
    return c.json(list.map((inv) => present(inv, now)));
  });

  app.delete("/:invitationId", async (c) => {
    if (!allowed(c, "room.invitations.manage")) {
      return c.json({ error: "forbidden" }, 403);
    }
    const done = await invitations.revoke(
      c.get("room").id,
      c.req.param("invitationId"),
    );
    return done ? c.json({ ok: true }) : c.json({ error: "not_found" }, 404);
  });

  return app;
}

/** `/api/invitations/:token`: what the person who received the link does. */
export function invitationRoutes(deps: RoomsDeps) {
  const app = new Hono<Env>();
  const { invitations } = deps;
  const limit = limitByIp(deps.invitationLimiter, deps.trustProxy);
  // One answer for every invalid link: unknown, expired, revoked, exhausted or archived room.
  const invalid = { error: "invalid_invitation" } as const;

  // Public: lets the page show the room name before asking to sign up or in.
  app.get("/:token", limit, async (c) => {
    const preview = await invitations.preview(c.req.param("token"));
    return preview
      ? c.json({ roomName: preview.roomName })
      : c.json(invalid, 404);
  });

  app.post(
    "/:token/accept",
    limit,
    requireUser(deps.auth, deps.users),
    async (c) => {
      const result = await invitations.accept(
        c.req.param("token"),
        c.get("user").id,
      );
      return result.ok
        ? c.json({ roomId: result.roomId, joined: result.joined })
        : c.json(invalid, 404);
    },
  );

  return app;
}
