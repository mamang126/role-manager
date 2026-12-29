import { afterEach, describe, expect, test } from "bun:test";
import {
  LastGmError,
  MemberExistsError,
  openDatabaseHandle,
  type DatabaseHandle,
} from "./index";
import { user } from "./schema";

let handle: DatabaseHandle | undefined;

afterEach(async () => {
  await handle?.settings.close();
  handle = undefined;
});

function setup() {
  handle = openDatabaseHandle(":memory:");
  const { db } = handle.auth;
  const now = new Date();
  for (const id of ["ana", "bea", "carlos"]) {
    db.insert(user)
      .values({
        id,
        name: id.toUpperCase(),
        email: `${id}@example.com`,
        emailVerified: false,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }
  return handle;
}

const newRoom = (createdBy = "ana") => ({
  name: "Mesa del jueves",
  systemId: "dnd5e",
  systemVersion: "5.2.1",
  createdBy,
});

describe("rooms repository", () => {
  test("creating a room makes the creator its only GM", async () => {
    const { rooms } = setup();
    const created = await rooms.create(newRoom());
    expect(await rooms.get(created.id)).toEqual(created);
    expect(await rooms.getMemberRole(created.id, "ana")).toBe("gm");
    expect((await rooms.listMembers(created.id)).map((m) => m.userId)).toEqual([
      "ana",
    ]);
  });

  test("lists only the rooms of that user, with the role", async () => {
    const { rooms } = setup();
    const a = await rooms.create(newRoom("ana"));
    const b = await rooms.create(newRoom("bea"));
    await rooms.addMember(b.id, "ana", "player");
    const mine = await rooms.listForUser("ana");
    expect(mine.map((r) => [r.id, r.role]).sort()).toEqual(
      [
        [a.id, "gm"],
        [b.id, "player"],
      ].sort(),
    );
    expect(await rooms.listForUser("carlos")).toEqual([]);
  });

  test("updates and archives", async () => {
    const { rooms } = setup();
    const r = await rooms.create(newRoom());
    expect((await rooms.update(r.id, { name: "Otra" }))?.name).toBe("Otra");
    expect((await rooms.archive(r.id))?.archivedAt).toBeNumber();
    expect(await rooms.update("missing", { name: "x" })).toBeUndefined();
    expect(await rooms.archive("missing")).toBeUndefined();
  });

  test("a duplicate member is rejected", async () => {
    const { rooms } = setup();
    const r = await rooms.create(newRoom());
    await rooms.addMember(r.id, "bea", "player");
    await expect(rooms.addMember(r.id, "bea", "player")).rejects.toBeInstanceOf(
      MemberExistsError,
    );
    await expect(rooms.addMember(r.id, "ana", "player")).rejects.toBeInstanceOf(
      MemberExistsError,
    );
  });

  test("the only GM cannot be removed or demoted", async () => {
    const { rooms } = setup();
    const r = await rooms.create(newRoom());
    await rooms.addMember(r.id, "bea", "player");
    await expect(rooms.removeMember(r.id, "ana")).rejects.toBeInstanceOf(
      LastGmError,
    );
    await expect(rooms.setRole(r.id, "ana", "player")).rejects.toBeInstanceOf(
      LastGmError,
    );
    expect(await rooms.getMemberRole(r.id, "ana")).toBe("gm");
  });

  test("simultaneous removals of two GMs leave one", async () => {
    const { rooms } = setup();
    const r = await rooms.create(newRoom());
    await rooms.addMember(r.id, "bea", "gm");
    const results = await Promise.allSettled([
      rooms.removeMember(r.id, "ana"),
      rooms.removeMember(r.id, "bea"),
    ]);
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((x) => x.status === "rejected")).toHaveLength(1);
    const members = await rooms.listMembers(r.id);
    expect(members.filter((m) => m.role === "gm")).toHaveLength(1);
  });

  test("removes a player and reports a missing one", async () => {
    const { rooms } = setup();
    const r = await rooms.create(newRoom());
    await rooms.addMember(r.id, "bea", "player");
    expect(await rooms.removeMember(r.id, "bea")).toBe(true);
    expect(await rooms.removeMember(r.id, "bea")).toBe(false);
    expect(await rooms.setRole(r.id, "bea", "gm")).toBe(false);
  });

  test("transfers the GM role", async () => {
    const { rooms } = setup();
    const r = await rooms.create(newRoom());
    await rooms.addMember(r.id, "bea", "player");
    expect(await rooms.transferGm(r.id, "ana", "bea")).toBe(true);
    expect(await rooms.getMemberRole(r.id, "ana")).toBe("player");
    expect(await rooms.getMemberRole(r.id, "bea")).toBe("gm");
    // Ana is no longer a GM, and Carlos is not a member.
    expect(await rooms.transferGm(r.id, "ana", "bea")).toBe(false);
    expect(await rooms.transferGm(r.id, "bea", "carlos")).toBe(false);
    expect(await rooms.transferGm(r.id, "bea", "bea")).toBe(false);
  });
});
