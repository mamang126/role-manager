import { afterEach, describe, expect, test } from "bun:test";
import { setRegistrationMode } from "./instance-settings";
import { createTestApp, PASSWORD, type TestApp } from "./test-helpers";

let t: TestApp;
afterEach(() => t.close());

describe("registration", () => {
  test("the first user becomes administrator and gets a session", async () => {
    t = createTestApp();
    const { res, cookie } = await t.register("ana@example.com");
    expect(res.status).toBe(200);
    expect(cookie).toContain("better-auth.session_token");
    const me = await t.call(cookie, "GET", "/api/me");
    expect(await me.json()).toMatchObject({
      email: "ana@example.com",
      role: "admin",
    });
  });

  test("two simultaneous first registrations: exactly one administrator", async () => {
    t = createTestApp({ auth: { max: 1000 } });
    await setRegistrationMode(t.handle.settings, "open");
    await Promise.all([
      t.register("ana@example.com"),
      t.register("bea@example.com"),
    ]);
    const roles = (await t.handle.users.list()).map((u) => u.role).sort();
    expect(roles).toEqual(["admin", "user"]);
  });

  test("with closed registration (the default), the second user needs an invitation", async () => {
    t = createTestApp();
    await t.register("ana@example.com");
    const denied = await t.register("bea@example.com");
    expect(denied.res.status).toBe(403);
    expect(await t.handle.users.count()).toBe(1);
    const bad = await t.register("bea@example.com", "not-a-real-token");
    expect(bad.res.status).toBe(403);
  });

  test("a valid invitation lets a closed instance register and joins the room", async () => {
    t = createTestApp();
    const ana = await t.register("ana@example.com");
    const room = await t.handle.rooms.create({
      name: "Mesa",
      systemId: "dnd5e",
      systemVersion: "5.2.1",
      createdBy: ana.id!,
    });
    const { token } = await t.handle.invitations.create({
      roomId: room.id,
      createdBy: ana.id!,
      expiresAt: Date.now() + 60_000,
      maxUses: 2,
    });
    const bea = await t.register("bea@example.com", token);
    expect(bea.res.status).toBe(200);
    expect(await bea.res.json()).toEqual({ ok: true, roomId: room.id });
    expect(await t.handle.rooms.getMemberRole(room.id, bea.id!)).toBe("player");
    expect(
      (await t.handle.users.list()).find((u) => u.id === bea.id)?.role,
    ).toBe("user");
  });

  test("open registration needs no invitation", async () => {
    t = createTestApp();
    await t.register("ana@example.com");
    await setRegistrationMode(t.handle.settings, "open");
    expect((await t.register("bea@example.com")).res.status).toBe(200);
  });

  test("a duplicate email gets the same generic error as other failures", async () => {
    t = createTestApp();
    await setRegistrationMode(t.handle.settings, "open");
    await t.register("ana@example.com");
    const dup = await t.register("ana@example.com");
    const weak = await t.call(undefined, "POST", "/api/auth/sign-up/email", {
      name: "X",
      email: "x@example.com",
      password: "short",
    });
    expect(dup.res.status).toBe(400);
    expect(weak.status).toBe(400);
    expect(await dup.res.json()).toEqual(await weak.json());
  });

  test("clients cannot choose their role or active flag", async () => {
    t = createTestApp();
    await t.register("ana@example.com");
    await setRegistrationMode(t.handle.settings, "open");
    await t.call(undefined, "POST", "/api/auth/sign-up/email", {
      name: "Mal",
      email: "mal@example.com",
      password: PASSWORD,
      role: "admin",
    });
    const mal = (await t.handle.users.list()).find(
      (u) => u.email === "mal@example.com",
    );
    expect(mal?.role).toBe("user");
  });

  test("a cross-site origin is refused on POST", async () => {
    t = createTestApp();
    const res = await t.app.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: { origin: "http://evil.example" },
      body: "{}",
    });
    expect(res.status).toBe(403);
  });
});

describe("sign in and session", () => {
  test("right password works; wrong password and unknown email give the same error", async () => {
    t = createTestApp();
    await t.register("ana@example.com");
    expect((await t.signIn("ana@example.com")).status).toBe(200);
    const wrong = await t.signIn("ana@example.com", "wrong-password");
    const unknown = await t.signIn("nobody@example.com");
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(await wrong.json()).toEqual(await unknown.json());
  });

  test("sign out ends the session", async () => {
    t = createTestApp();
    const { cookie } = await t.register("ana@example.com");
    expect((await t.call(cookie, "GET", "/api/me")).status).toBe(200);
    const out = await t.call(cookie, "POST", "/api/auth/sign-out", {});
    expect(out.status).toBe(200);
    expect((await t.call(cookie, "GET", "/api/me")).status).toBe(401);
  });

  test("a deactivated user cannot sign in, and looks like a wrong password", async () => {
    t = createTestApp();
    await t.register("ana@example.com");
    const bea = await t.register("bea@example.com").catch(() => undefined);
    expect(bea?.res.status).toBe(403);
    await setRegistrationMode(t.handle.settings, "open");
    const b = await t.register("bea@example.com");
    expect(await t.handle.users.setActive(b.id!, false)).toBe(true);
    expect((await t.call(b.cookie, "GET", "/api/me")).status).toBe(401);
    const res = await t.signIn("bea@example.com");
    const wrong = await t.signIn("ana@example.com", "wrong-password");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual(await wrong.json());
  });
});

describe("rate limit", () => {
  test("sign-in attempts are limited per address", async () => {
    t = createTestApp({ auth: { max: 3 } });
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) {
      statuses.push((await t.signIn("ana@example.com", "wrong-pass1")).status);
    }
    expect(statuses).toEqual([401, 401, 401, 429, 429]);
  });

  test("registration attempts are limited per address", async () => {
    t = createTestApp({ auth: { max: 2 } });
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) {
      statuses.push((await t.register(`u${i}@example.com`)).res.status);
    }
    expect(statuses[2]).toBe(429);
    expect(statuses[3]).toBe(429);
  });

  test("failed sign-ins are limited per account, known or not", async () => {
    t = createTestApp({ account: { max: 3 } });
    await t.register("ana@example.com");
    for (const email of ["ana@example.com", "nobody@example.com"]) {
      const statuses: number[] = [];
      for (let i = 0; i < 4; i++) {
        // Capitals and another address make no difference.
        const typed = i % 2 ? email.toUpperCase() : email;
        statuses.push((await t.signIn(typed, "wrong-pass1")).status);
      }
      expect(statuses).toEqual([401, 401, 401, 429]);
    }
  });

  test("a successful sign-in forgets the failures of the account", async () => {
    t = createTestApp({ account: { max: 3 } });
    await t.register("ana@example.com");
    for (let round = 0; round < 2; round++) {
      await t.signIn("ana@example.com", "wrong-pass1");
      await t.signIn("ana@example.com", "wrong-pass1");
      expect((await t.signIn("ana@example.com")).status).toBe(200);
    }
  });
});

describe("instance info", () => {
  test("is public and reports the registration mode", async () => {
    t = createTestApp();
    const res = await t.call(undefined, "GET", "/api/instance");
    expect(await res.json()).toEqual({
      registration: "invite",
      hasUsers: false,
      publicUrl: "http://localhost:3000",
    });
  });
});

describe("Better Auth endpoints are deny-by-default", () => {
  test("path variants cannot reach sign-up or sign-in around our rules", async () => {
    t = createTestApp({ auth: { max: 2 } });
    await t.register("ana@example.com");
    for (const path of [
      "/api/auth/sign-up/email/",
      "/api/auth//sign-up/email",
      "/api/auth/sign-up/Email",
      "/api/auth/sign-in/email/",
      "/api/auth/sign-in//email",
    ]) {
      const res = await t.call(undefined, "POST", path, {
        name: "Mal",
        email: "mal@example.com",
        password: PASSWORD,
      });
      expect(res.status).toBe(404);
    }
    expect(await t.handle.users.count()).toBe(1);
  });

  test("other Better Auth features are not exposed", async () => {
    t = createTestApp();
    const { cookie } = await t.register("ana@example.com");
    for (const [method, path] of [
      ["POST", "/api/auth/change-password"],
      ["POST", "/api/auth/update-user"],
      ["GET", "/api/auth/list-sessions"],
      ["POST", "/api/auth/delete-user"],
      ["POST", "/api/auth/request-password-reset"],
    ] as const) {
      expect((await t.call(cookie, method, path, {})).status).toBe(404);
    }
    expect((await t.call(cookie, "GET", "/api/auth/get-session")).status).toBe(
      200,
    );
  });
});
