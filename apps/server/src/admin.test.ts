import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { websocket } from "@hono/bun";
import { setRegistrationMode } from "./instance-settings";
import { createTestApp, ORIGIN, type TestApp } from "./test-helpers";

let t: TestApp;
let admin: { cookie: string; id?: string };
let bea: { cookie: string; id?: string };

beforeEach(async () => {
  t = createTestApp();
  admin = await t.register("admin@example.com");
  await setRegistrationMode(t.handle.settings, "open");
  bea = await t.register("bea@example.com");
});
afterEach(() => t.close());

describe("user management", () => {
  test("the administrator lists users; a normal user and anonymous cannot", async () => {
    const res = await t.call(admin.cookie, "GET", "/api/admin/users");
    const list = (await res.json()) as { email: string; role: string }[];
    expect(list.map((u) => [u.email, u.role])).toEqual([
      ["admin@example.com", "admin"],
      ["bea@example.com", "user"],
    ]);
    expect(JSON.stringify(list)).not.toContain("password");
    expect((await t.call(bea.cookie, "GET", "/api/admin/users")).status).toBe(
      403,
    );
    expect((await t.call(undefined, "GET", "/api/admin/users")).status).toBe(
      401,
    );
  });

  test("every admin route refuses a normal user", async () => {
    for (const [method, path] of [
      ["POST", `/api/admin/users/${admin.id}/deactivate`],
      ["POST", `/api/admin/users/${admin.id}/reactivate`],
      ["POST", `/api/admin/users/${admin.id}/password-reset`],
      ["GET", "/api/admin/settings"],
      ["PUT", "/api/admin/settings"],
    ] as const) {
      const res = await t.call(bea.cookie, method, path, {
        registration: "open",
      });
      expect(res.status).toBe(403);
    }
    expect((await t.handle.users.get(admin.id!))?.active).toBe(true);
  });

  test("deactivating cuts the sessions; reactivating lets the user sign in again", async () => {
    expect((await t.call(bea.cookie, "GET", "/api/me")).status).toBe(200);
    const off = await t.call(
      admin.cookie,
      "POST",
      `/api/admin/users/${bea.id}/deactivate`,
    );
    expect(off.status).toBe(200);
    expect((await t.call(bea.cookie, "GET", "/api/me")).status).toBe(401);
    expect((await t.signIn("bea@example.com")).status).toBe(401);
    await t.call(admin.cookie, "POST", `/api/admin/users/${bea.id}/reactivate`);
    expect((await t.signIn("bea@example.com")).status).toBe(200);
  });

  test("the last administrator cannot be deactivated", async () => {
    const res = await t.call(
      admin.cookie,
      "POST",
      `/api/admin/users/${admin.id}/deactivate`,
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "last_admin" });
    expect((await t.call(admin.cookie, "GET", "/api/me")).status).toBe(200);
    expect(
      (await t.call(admin.cookie, "POST", "/api/admin/users/nobody/deactivate"))
        .status,
    ).toBe(404);
  });

  test("the administrator changes the registration mode", async () => {
    const res = await t.call(admin.cookie, "PUT", "/api/admin/settings", {
      registration: "invite",
    });
    expect(await res.json()).toEqual({ registration: "invite" });
    const info = await t.call(undefined, "GET", "/api/instance");
    expect(await info.json()).toMatchObject({ registration: "invite" });
    expect(
      (
        await t.call(admin.cookie, "PUT", "/api/admin/settings", {
          registration: "anything",
        })
      ).status,
    ).toBe(400);
  });
});

describe("open WebSockets", () => {
  test("deactivating a user closes their open socket", async () => {
    const server = Bun.serve({ port: 0, fetch: t.app.fetch, websocket });
    try {
      const ws = new WebSocket(`ws://localhost:${server.port}/ws`, {
        headers: { origin: ORIGIN, cookie: bea.cookie },
      } as never);
      await new Promise<void>((resolve, reject) => {
        ws.onopen = () => resolve();
        ws.onerror = () => reject(new Error("connection failed"));
      });
      const closed = new Promise<number>((resolve) => {
        ws.onclose = (e) => resolve(e.code);
      });
      const res = await t.call(
        admin.cookie,
        "POST",
        `/api/admin/users/${bea.id}/deactivate`,
      );
      expect(res.status).toBe(200);
      expect(await closed).toBe(4403);
    } finally {
      await server.stop(true);
    }
  });
});
