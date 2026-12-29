import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { setRegistrationMode } from "./instance-settings";
import { createTestApp, ORIGIN, type TestApp } from "./test-helpers";

let t: TestApp;
let ana: { cookie: string; id?: string };
let bea: { cookie: string; id?: string };
let carlos: { cookie: string; id?: string };
let roomId: string;

beforeEach(async () => {
  t = createTestApp();
  ana = await t.register("ana@example.com");
  await setRegistrationMode(t.handle.settings, "open");
  bea = await t.register("bea@example.com");
  carlos = await t.register("carlos@example.com");
  const res = await t.call(ana.cookie, "POST", "/api/rooms", {
    name: "Mesa",
    systemId: "dnd5e",
  });
  roomId = ((await res.json()) as { id: string }).id;
});
afterEach(() => t.close());

const base = () => `/api/rooms/${roomId}/invitations`;

async function invite(body: unknown = {}) {
  const res = await t.call(ana.cookie, "POST", base(), body);
  expect(res.status).toBe(201);
  const json = (await res.json()) as { id: string; url: string };
  return { ...json, token: json.url.split("/invite/")[1]! };
}

describe("create, list and revoke", () => {
  test("the GM creates a link built on PUBLIC_URL; the token is never listed again", async () => {
    const inv = await invite({ expiresInHours: 2, maxUses: 3 });
    expect(inv.url.startsWith(`${ORIGIN}/invite/`)).toBe(true);
    const list = await t.call(ana.cookie, "GET", base());
    const text = await list.text();
    expect(text).not.toContain(inv.token);
    expect(JSON.parse(text)).toMatchObject([
      { id: inv.id, maxUses: 3, uses: 0, status: "active" },
    ]);
  });

  test("a player cannot manage invitations; an outsider gets 404", async () => {
    await t.handle.rooms.addMember(roomId, bea.id!, "player");
    expect((await t.call(bea.cookie, "POST", base(), {})).status).toBe(403);
    expect((await t.call(bea.cookie, "GET", base())).status).toBe(403);
    expect(
      (await t.call(bea.cookie, "DELETE", `${base()}/whatever`)).status,
    ).toBe(403);
    expect((await t.call(carlos.cookie, "POST", base(), {})).status).toBe(404);
    expect((await t.call(carlos.cookie, "GET", base())).status).toBe(404);
    expect((await t.call(undefined, "GET", base())).status).toBe(401);
  });

  test("validates limits and refuses archived rooms", async () => {
    expect(
      (await t.call(ana.cookie, "POST", base(), { maxUses: 0 })).status,
    ).toBe(400);
    expect(
      (await t.call(ana.cookie, "POST", base(), { expiresInHours: 99999 }))
        .status,
    ).toBe(400);
    await t.call(ana.cookie, "POST", `/api/rooms/${roomId}/archive`);
    expect((await t.call(ana.cookie, "POST", base(), {})).status).toBe(409);
  });

  test("revoking stops the link; another room's id cannot be revoked", async () => {
    const inv = await invite();
    expect(
      (await t.call(ana.cookie, "DELETE", `${base()}/${inv.id}`)).status,
    ).toBe(200);
    const accept = await t.call(
      bea.cookie,
      "POST",
      `/api/invitations/${inv.token}/accept`,
    );
    expect(accept.status).toBe(404);
    expect((await t.call(ana.cookie, "DELETE", `${base()}/nope`)).status).toBe(
      404,
    );
  });
});

describe("preview and accept", () => {
  test("anyone can see the room name of a valid link", async () => {
    const inv = await invite();
    const res = await t.call(undefined, "GET", `/api/invitations/${inv.token}`);
    expect(await res.json()).toEqual({ roomName: "Mesa" });
  });

  test("accepting adds the member; accepting twice neither duplicates nor spends another use", async () => {
    const inv = await invite({ maxUses: 2 });
    const path = `/api/invitations/${inv.token}/accept`;
    const first = await t.call(bea.cookie, "POST", path);
    expect(await first.json()).toEqual({ roomId, joined: true });
    const second = await t.call(bea.cookie, "POST", path);
    expect(await second.json()).toEqual({ roomId, joined: false });
    expect(await t.handle.rooms.listMembers(roomId)).toHaveLength(2);
    const list = await t.call(ana.cookie, "GET", base());
    expect(await list.json()).toMatchObject([{ uses: 1 }]);
  });

  test("accepting needs a session", async () => {
    const inv = await invite();
    const res = await t.call(
      undefined,
      "POST",
      `/api/invitations/${inv.token}/accept`,
    );
    expect(res.status).toBe(401);
  });

  test("expired, revoked, exhausted and unknown links all answer the same", async () => {
    const answers: string[] = [];
    const expired = await t.handle.invitations.create({
      roomId,
      createdBy: ana.id!,
      expiresAt: Date.now() - 1000,
      maxUses: 5,
    });
    answers.push(
      await (
        await t.call(
          bea.cookie,
          "POST",
          `/api/invitations/${expired.token}/accept`,
        )
      ).text(),
    );
    const revoked = await invite();
    await t.call(ana.cookie, "DELETE", `${base()}/${revoked.id}`);
    answers.push(
      await (
        await t.call(
          bea.cookie,
          "POST",
          `/api/invitations/${revoked.token}/accept`,
        )
      ).text(),
    );
    const single = await invite({ maxUses: 1 });
    await t.call(
      carlos.cookie,
      "POST",
      `/api/invitations/${single.token}/accept`,
    );
    // Bea is not a member yet, so this is a real rejection, not "already a member".
    answers.push(
      await (
        await t.call(
          bea.cookie,
          "POST",
          `/api/invitations/${single.token}/accept`,
        )
      ).text(),
    );
    answers.push(
      await (
        await t.call(
          bea.cookie,
          "POST",
          `/api/invitations/unknown-token/accept`,
        )
      ).text(),
    );
    expect(new Set(answers).size).toBe(1);
    expect(JSON.parse(answers[0]!)).toEqual({ error: "invalid_invitation" });
  });

  test("two people accepting a single-use link at once: only one gets in", async () => {
    const inv = await invite({ maxUses: 1 });
    const path = `/api/invitations/${inv.token}/accept`;
    const [a, b] = await Promise.all([
      t.call(bea.cookie, "POST", path),
      t.call(carlos.cookie, "POST", path),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 404]);
    expect(await t.handle.rooms.listMembers(roomId)).toHaveLength(2);
  });

  test("attempts are limited per address", async () => {
    await t.close();
    t = createTestApp({ invitations: { max: 3 } });
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) {
      statuses.push(
        (await t.call(undefined, "GET", "/api/invitations/guess")).status,
      );
    }
    expect(statuses).toEqual([404, 404, 404, 429, 429]);
  });
});
