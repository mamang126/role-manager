import { afterEach, describe, expect, test } from "bun:test";
import { openDatabaseHandle, type DatabaseHandle } from "./index";
import { user } from "./schema";

let handle: DatabaseHandle | undefined;

afterEach(async () => {
  await handle?.settings.close();
  handle = undefined;
});

async function setup() {
  handle = openDatabaseHandle(":memory:");
  const now = new Date();
  for (const id of ["ana", "bea"]) {
    handle.auth.db
      .insert(user)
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
  await handle.rooms.addMember(room.id, "bea", "player");
  const created = await handle.characters.create({
    ownerId: "bea",
    systemId: "dnd5e",
    schemaVersion: 2,
    data: { name: "Brida" },
    roomId: room.id,
  });
  return { ...handle, room, created };
}

const play = { userId: "bea", kind: "play" };

describe("characters repository", () => {
  test("a stale revision does not overwrite", async () => {
    const { characters, created } = await setup();
    const first = await characters.update(
      created.id,
      1,
      { data: { name: "A" } },
      play,
    );
    expect(first.ok).toBe(true);
    expect(
      await characters.update(created.id, 1, { data: { name: "B" } }, play),
    ).toEqual({ ok: false, reason: "conflict" });
    expect((await characters.get(created.id))?.data).toEqual({ name: "A" });
  });

  test("logs who changed it, and undoes one step", async () => {
    const { characters, created } = await setup();
    await characters.update(
      created.id,
      1,
      { data: { name: "A" } },
      { userId: "ana", kind: "play" },
    );
    const undone = await characters.undo(created.id, 2, "bea", true);
    expect(undone.ok && undone.character.data).toEqual({ name: "Brida" });
    expect(await characters.undo(created.id, 2, "bea", true)).toEqual({
      ok: false,
      reason: "conflict",
    });
    expect(await characters.undo(created.id, 3, "bea", true)).toEqual({
      ok: false,
      reason: "nothing_to_undo",
    });
    expect(
      (await characters.listChanges(created.id)).map((c) => [c.userId, c.kind]),
    ).toEqual([
      ["bea", "undo"],
      ["ana", "play"],
    ]);
  });

  test("an edit after a change of the game cannot be undone", async () => {
    const { characters, created } = await setup();
    await characters.update(created.id, 1, { data: { name: "A" } }, play);
    await characters.update(
      created.id,
      2,
      { data: { name: "B" } },
      { userId: "bea", kind: "edit" },
    );
    expect((await characters.undo(created.id, 3, "bea", true)).ok).toBe(false);
  });

  test("someone else's change is only undone with permission, and nothing changes otherwise", async () => {
    const { characters, created } = await setup();
    await characters.update(
      created.id,
      1,
      { data: { name: "A" } },
      { userId: "ana", kind: "play" },
    );
    expect(await characters.undo(created.id, 2, "bea", false)).toEqual({
      ok: false,
      reason: "forbidden",
    });
    const same = await characters.get(created.id);
    expect(same?.revision).toBe(2);
    expect(same?.data).toEqual({ name: "A" });
    expect((await characters.listChanges(created.id)).length).toBe(1);
    expect((await characters.undo(created.id, 2, "ana", false)).ok).toBe(true);
  });

  test("an expelled player takes the character out of the room", async () => {
    const { characters, rooms, room, created } = await setup();
    await rooms.removeMember(room.id, "bea");
    expect((await characters.get(created.id))?.roomId).toBeNull();
    expect(await characters.listByRoom(room.id)).toEqual([]);
  });
});
