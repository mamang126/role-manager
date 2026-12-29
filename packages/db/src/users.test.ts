import { afterEach, describe, expect, test } from "bun:test";
import {
  LastAdminError,
  openDatabaseHandle,
  type DatabaseHandle,
} from "./index";
import { session, user } from "./schema";

let handle: DatabaseHandle | undefined;

afterEach(async () => {
  await handle?.settings.close();
  handle = undefined;
});

function addUser(h: DatabaseHandle, id: string) {
  const now = new Date();
  h.auth.db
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

function addSession(h: DatabaseHandle, userId: string, token: string) {
  const now = new Date();
  h.auth.db
    .insert(session)
    .values({
      id: token,
      token,
      userId,
      expiresAt: new Date(Date.now() + 1e6),
      createdAt: now,
      updatedAt: now,
    })
    .run();
}

describe("users repository", () => {
  test("only the first user becomes administrator", async () => {
    handle = openDatabaseHandle(":memory:");
    for (const id of ["a", "b", "c"]) addUser(handle, id);
    const roles = (await handle.users.list()).map((u) => [u.id, u.role]);
    expect(roles).toEqual([
      ["a", "admin"],
      ["b", "user"],
      ["c", "user"],
    ]);
  });

  test("counts and gets users", async () => {
    handle = openDatabaseHandle(":memory:");
    expect(await handle.users.count()).toBe(0);
    addUser(handle, "a");
    expect(await handle.users.count()).toBe(1);
    expect((await handle.users.get("a"))?.active).toBe(true);
    expect(await handle.users.get("zzz")).toBeUndefined();
  });

  test("deactivating removes sessions; reactivating restores access", async () => {
    handle = openDatabaseHandle(":memory:");
    addUser(handle, "a");
    addUser(handle, "b");
    addSession(handle, "b", "t1");
    addSession(handle, "a", "t2");
    expect(await handle.users.setActive("b", false)).toBe(true);
    expect((await handle.users.get("b"))?.active).toBe(false);
    const left = handle.auth.db.select().from(session).all();
    expect(left.map((s) => s.userId)).toEqual(["a"]);
    expect(await handle.users.setActive("b", true)).toBe(true);
    expect((await handle.users.get("b"))?.active).toBe(true);
    expect(await handle.users.setActive("nope", false)).toBe(false);
  });

  test("the last active administrator cannot be deactivated", async () => {
    handle = openDatabaseHandle(":memory:");
    addUser(handle, "a");
    await expect(handle.users.setActive("a", false)).rejects.toBeInstanceOf(
      LastAdminError,
    );
    expect((await handle.users.get("a"))?.active).toBe(true);
  });
});
