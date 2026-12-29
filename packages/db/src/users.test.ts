import { Database } from "bun:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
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

describe("password reset links", () => {
  const HOUR = 3_600_000;

  test("a token works once and returns its user", async () => {
    handle = openDatabaseHandle(":memory:");
    addUser(handle, "a");
    addUser(handle, "b");
    const { token } = await handle.users.createPasswordReset({
      userId: "b",
      createdBy: "a",
      ttlMs: 24 * HOUR,
    });
    expect(await handle.users.consumePasswordReset(token)).toBe("b");
    expect(await handle.users.consumePasswordReset(token)).toBeUndefined();
  });

  test("an expired or unknown token does nothing", async () => {
    handle = openDatabaseHandle(":memory:");
    addUser(handle, "a");
    const now = Date.now();
    const { token } = await handle.users.createPasswordReset({
      userId: "a",
      createdBy: "a",
      ttlMs: 24 * HOUR,
      now,
    });
    expect(
      await handle.users.consumePasswordReset(token, now + 24 * HOUR),
    ).toBeUndefined();
    expect(await handle.users.consumePasswordReset("nope")).toBeUndefined();
  });

  test("a new link replaces the previous one", async () => {
    handle = openDatabaseHandle(":memory:");
    addUser(handle, "a");
    const first = await handle.users.createPasswordReset({
      userId: "a",
      createdBy: "a",
      ttlMs: HOUR,
    });
    const second = await handle.users.createPasswordReset({
      userId: "a",
      createdBy: "a",
      ttlMs: HOUR,
    });
    expect(
      await handle.users.consumePasswordReset(first.token),
    ).toBeUndefined();
    expect(await handle.users.consumePasswordReset(second.token)).toBe("a");
  });

  test("only one of two simultaneous uses wins", async () => {
    handle = openDatabaseHandle(":memory:");
    addUser(handle, "a");
    const { token } = await handle.users.createPasswordReset({
      userId: "a",
      createdBy: "a",
      ttlMs: HOUR,
    });
    const results = await Promise.all([
      handle.users.consumePasswordReset(token),
      handle.users.consumePasswordReset(token),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  test("a deactivated user's link does not work", async () => {
    handle = openDatabaseHandle(":memory:");
    addUser(handle, "a");
    addUser(handle, "b");
    const { token } = await handle.users.createPasswordReset({
      userId: "b",
      createdBy: "a",
      ttlMs: HOUR,
    });
    await handle.users.setActive("b", false);
    expect(await handle.users.consumePasswordReset(token)).toBeUndefined();
  });
});

describe("upgrading a phase 0 database", () => {
  test("the earliest existing user becomes administrator, and the next one does not", async () => {
    const dir = await mkdtemp(join(tmpdir(), "role-manager-upgrade-"));
    const path = join(dir, "old.db");
    try {
      handle = openDatabaseHandle(path);
      addUser(handle, "first");
      addUser(handle, "second");
      await handle.settings.close();
      handle = undefined;

      // Back to how phase 0 left it: users with the default role and no administrator.
      const raw = new Database(path);
      raw.exec("UPDATE user SET role = 'user'");
      const migration = readdirSync(
        fileURLToPath(new URL("../drizzle", import.meta.url)),
      ).find((f) => f.endsWith("_promote_first_admin.sql"));
      expect(migration).toBeDefined();
      raw.exec(
        readFileSync(
          fileURLToPath(new URL(`../drizzle/${migration}`, import.meta.url)),
          "utf8",
        ),
      );
      raw.close();

      handle = openDatabaseHandle(path);
      addUser(handle, "third");
      expect((await handle.users.list()).map((u) => [u.id, u.role])).toEqual([
        ["first", "admin"],
        ["second", "user"],
        ["third", "user"],
      ]);
    } finally {
      await handle?.settings.close();
      handle = undefined;
      await rm(dir, { recursive: true, force: true });
    }
  });
});
