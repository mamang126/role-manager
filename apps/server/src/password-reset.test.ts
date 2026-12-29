import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { setRegistrationMode } from "./instance-settings";
import { createTestApp, PASSWORD, type TestApp } from "./test-helpers";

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

async function link(cookie = admin.cookie, userId = bea.id) {
  const res = await t.call(
    cookie,
    "POST",
    `/api/admin/users/${userId}/password-reset`,
  );
  return res;
}

const tokenOf = (url: string) => url.split("/reset/")[1]!;

describe("password reset links", () => {
  test("the administrator gets a link, not a password", async () => {
    const res = await link();
    expect(res.status).toBe(201);
    const body = (await res.json()) as { url: string; expiresAt: number };
    expect(body.url).toContain("/reset/");
    expect(body.expiresAt - Date.now()).toBeGreaterThan(23 * 3_600_000);
    expect(body.expiresAt - Date.now()).toBeLessThanOrEqual(24 * 3_600_000);
    expect(Object.keys(body).sort()).toEqual(["expiresAt", "url"]);
  });

  test("only an administrator can generate one", async () => {
    expect((await link(bea.cookie, admin.id)).status).toBe(403);
    expect(
      (
        await t.call(
          undefined,
          "POST",
          `/api/admin/users/${bea.id}/password-reset`,
        )
      ).status,
    ).toBe(401);
    expect((await link(admin.cookie, "nobody")).status).toBe(404);
  });

  test("correct use sets the password and closes every session", async () => {
    const other = await t.signIn("bea@example.com");
    expect(other.status).toBe(200);
    const { url } = (await (await link()).json()) as { url: string };
    const res = await t.call(
      undefined,
      "POST",
      `/api/password-reset/${tokenOf(url)}`,
      { password: "a-brand-new-password" },
    );
    expect(res.status).toBe(200);
    expect((await t.call(bea.cookie, "GET", "/api/me")).status).toBe(401);
    expect((await t.signIn("bea@example.com", PASSWORD)).status).toBe(401);
    expect(
      (await t.signIn("bea@example.com", "a-brand-new-password")).status,
    ).toBe(200);
  });

  test("a second use fails", async () => {
    const { url } = (await (await link()).json()) as { url: string };
    const path = `/api/password-reset/${tokenOf(url)}`;
    expect(
      (await t.call(undefined, "POST", path, { password: "first-password-1" }))
        .status,
    ).toBe(200);
    expect(
      (await t.call(undefined, "POST", path, { password: "second-password-2" }))
        .status,
    ).toBe(404);
    expect((await t.signIn("bea@example.com", "first-password-1")).status).toBe(
      200,
    );
  });

  test("an expired link fails", async () => {
    const { token } = await t.handle.users.createPasswordReset({
      userId: bea.id!,
      createdBy: admin.id!,
      ttlMs: -1000,
    });
    const res = await t.call(
      undefined,
      "POST",
      `/api/password-reset/${token}`,
      {
        password: "a-brand-new-password",
      },
    );
    expect(res.status).toBe(404);
    expect((await t.signIn("bea@example.com")).status).toBe(200);
  });

  test("a weak password is refused without spending the link", async () => {
    const { url } = (await (await link()).json()) as { url: string };
    const path = `/api/password-reset/${tokenOf(url)}`;
    expect(
      (await t.call(undefined, "POST", path, { password: "short" })).status,
    ).toBe(400);
    expect(
      (await t.call(undefined, "POST", path, { password: "long-enough-pass" }))
        .status,
    ).toBe(200);
  });

  test("an unknown token answers the same as an expired one", async () => {
    const res = await t.call(undefined, "POST", "/api/password-reset/unknown", {
      password: "a-brand-new-password",
    });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "invalid_link" });
  });
});
