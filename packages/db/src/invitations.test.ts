import { afterEach, describe, expect, test } from "bun:test";
import { openDatabaseHandle, type DatabaseHandle } from "./index";
import { invitation, user } from "./schema";

let handle: DatabaseHandle | undefined;

afterEach(async () => {
  await handle?.settings.close();
  handle = undefined;
});

const HOUR = 3_600_000;

async function setup() {
  handle = openDatabaseHandle(":memory:");
  const { db } = handle.auth;
  const now = new Date();
  for (const id of ["ana", "bea", "carlos"]) {
    db.insert(user)
      .values({
        id,
        name: id,
        email: `${id}@example.com`,
        emailVerified: false,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }
  const room = await handle.rooms.create({
    name: "Mesa",
    systemId: "dnd5e",
    systemVersion: "5.2.1",
    createdBy: "ana",
  });
  return { ...handle, room };
}

const make = (
  roomId: string,
  over: Partial<{ expiresAt: number; maxUses: number }> = {},
) => ({
  roomId,
  createdBy: "ana",
  expiresAt: Date.now() + HOUR,
  maxUses: 5,
  ...over,
});

describe("invitations repository", () => {
  test("stores only the hash of the token", async () => {
    const { invitations, auth, room } = await setup();
    const { invitation: inv, token } = await invitations.create(make(room.id));
    const row = auth.db.select().from(invitation).get();
    expect(row?.tokenHash).not.toBe(token);
    expect(JSON.stringify(row)).not.toContain(token);
    const listed = await invitations.listForRoom(room.id);
    expect(listed).toEqual([inv]);
    expect(JSON.stringify(listed)).not.toContain(token);
  });

  test("accepts a valid token and adds a player", async () => {
    const { invitations, rooms, room } = await setup();
    const { token } = await invitations.create(make(room.id));
    expect(await invitations.accept(token, "bea")).toEqual({
      ok: true,
      roomId: room.id,
      joined: true,
    });
    expect(await rooms.getMemberRole(room.id, "bea")).toBe("player");
  });

  test("accepting twice does not duplicate the member nor spend another use", async () => {
    const { invitations, rooms, room } = await setup();
    const { token } = await invitations.create(make(room.id));
    await invitations.accept(token, "bea");
    expect(await invitations.accept(token, "bea")).toMatchObject({
      ok: true,
      joined: false,
    });
    expect((await invitations.listForRoom(room.id))[0]?.uses).toBe(1);
    expect(await rooms.listMembers(room.id)).toHaveLength(2);
  });

  test("an unknown token is rejected", async () => {
    const { invitations } = await setup();
    expect(await invitations.accept("nope", "bea")).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await invitations.preview("nope")).toBeUndefined();
  });

  test("an expired invitation is rejected", async () => {
    const { invitations, rooms, room } = await setup();
    const { token } = await invitations.create(make(room.id));
    const later = Date.now() + 2 * HOUR;
    expect(await invitations.accept(token, "bea", later)).toEqual({
      ok: false,
      reason: "expired",
    });
    expect(await invitations.preview(token, later)).toBeUndefined();
    expect(await rooms.getMemberRole(room.id, "bea")).toBeUndefined();
  });

  test("a revoked invitation is rejected, and revoking twice is fine", async () => {
    const { invitations, room } = await setup();
    const { invitation: inv, token } = await invitations.create(make(room.id));
    expect(await invitations.revoke(room.id, inv.id)).toBe(true);
    expect(await invitations.revoke(room.id, inv.id)).toBe(true);
    expect(await invitations.revoke("other-room", inv.id)).toBe(false);
    expect(await invitations.accept(token, "bea")).toEqual({
      ok: false,
      reason: "revoked",
    });
  });

  test("an exhausted invitation is rejected", async () => {
    const { invitations, room } = await setup();
    const { token } = await invitations.create(make(room.id, { maxUses: 1 }));
    await invitations.accept(token, "bea");
    expect(await invitations.accept(token, "carlos")).toEqual({
      ok: false,
      reason: "exhausted",
    });
  });

  test("two people accepting the last use at once: only one gets in", async () => {
    const { invitations, rooms, room } = await setup();
    const { token } = await invitations.create(make(room.id, { maxUses: 1 }));
    const results = await Promise.all([
      invitations.accept(token, "bea"),
      invitations.accept(token, "carlos"),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toHaveLength(1);
    expect(await rooms.listMembers(room.id)).toHaveLength(2);
    expect((await invitations.listForRoom(room.id))[0]?.uses).toBe(1);
  });

  test("an archived room does not accept invitations", async () => {
    const { invitations, rooms, room } = await setup();
    const { token } = await invitations.create(make(room.id));
    await rooms.archive(room.id);
    expect(await invitations.accept(token, "bea")).toEqual({
      ok: false,
      reason: "room_archived",
    });
  });

  test("preview gives the room name of a usable token", async () => {
    const { invitations, room } = await setup();
    const { token } = await invitations.create(make(room.id));
    expect(await invitations.preview(token)).toEqual({
      roomId: room.id,
      roomName: "Mesa",
    });
  });
});
