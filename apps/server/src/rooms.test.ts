import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { setRegistrationMode } from "./instance-settings";
import { createTestApp, type TestApp } from "./test-helpers";

let t: TestApp;
let admin: { cookie: string; id?: string };
let ana: { cookie: string; id?: string };
let bea: { cookie: string; id?: string };
let carlos: { cookie: string; id?: string };

beforeEach(async () => {
  t = createTestApp();
  admin = await t.register("admin@example.com");
  await setRegistrationMode(t.handle.settings, "open");
  ana = await t.register("ana@example.com");
  bea = await t.register("bea@example.com");
  carlos = await t.register("carlos@example.com");
});
afterEach(() => t.close());

async function newRoom(owner = ana) {
  const res = await t.call(owner.cookie, "POST", "/api/rooms", {
    name: "Mesa del jueves",
    systemId: "dnd5e",
  });
  expect(res.status).toBe(201);
  return (await res.json()) as { id: string };
}

async function join(roomId: string, user: { id?: string }) {
  await t.handle.rooms.addMember(roomId, user.id!, "player");
}

describe("create and list", () => {
  test("a signed-in user creates a room and becomes its GM", async () => {
    const room = await newRoom();
    const list = await t.call(ana.cookie, "GET", "/api/rooms");
    expect(await list.json()).toMatchObject([
      { id: room.id, role: "gm", systemVersion: "5.2.1", archived: false },
    ]);
  });

  test("anonymous cannot create or list", async () => {
    expect((await t.call(undefined, "GET", "/api/rooms")).status).toBe(401);
    const res = await t.call(undefined, "POST", "/api/rooms", {
      name: "x",
      systemId: "dnd5e",
    });
    expect(res.status).toBe(401);
  });

  test("rejects an unknown system and an empty name", async () => {
    const bad = await t.call(ana.cookie, "POST", "/api/rooms", {
      name: "Mesa",
      systemId: "pf2e",
    });
    const empty = await t.call(ana.cookie, "POST", "/api/rooms", {
      name: "  ",
      systemId: "dnd5e",
    });
    expect(bad.status).toBe(400);
    expect(empty.status).toBe(400);
  });

  test("lists only my rooms", async () => {
    await newRoom(ana);
    const list = await t.call(bea.cookie, "GET", "/api/rooms");
    expect(await list.json()).toEqual([]);
  });
});

describe("view", () => {
  test("members see the room; outsiders and administrators get 404", async () => {
    const room = await newRoom();
    await join(room.id, bea);
    const path = `/api/rooms/${room.id}`;
    expect((await t.call(ana.cookie, "GET", path)).status).toBe(200);
    expect((await t.call(bea.cookie, "GET", path)).status).toBe(200);
    expect((await t.call(carlos.cookie, "GET", path)).status).toBe(404);
    expect((await t.call(admin.cookie, "GET", path)).status).toBe(404);
    expect((await t.call(undefined, "GET", path)).status).toBe(401);
    expect(
      (await t.call(carlos.cookie, "GET", "/api/rooms/does-not-exist")).status,
    ).toBe(404);
  });

  test("a missing room and a foreign room answer the same", async () => {
    const room = await newRoom();
    const foreign = await t.call(carlos.cookie, "GET", `/api/rooms/${room.id}`);
    const missing = await t.call(carlos.cookie, "GET", "/api/rooms/nope");
    expect(foreign.status).toBe(missing.status);
    expect(await foreign.json()).toEqual(await missing.json());
  });
});

describe("edit and archive", () => {
  test("the GM edits; a player gets 403; an outsider 404", async () => {
    const room = await newRoom();
    await join(room.id, bea);
    const path = `/api/rooms/${room.id}`;
    const ok = await t.call(ana.cookie, "PATCH", path, { name: "Nueva" });
    expect(await ok.json()).toMatchObject({ name: "Nueva" });
    expect(
      (await t.call(bea.cookie, "PATCH", path, { name: "X" })).status,
    ).toBe(403);
    expect(
      (await t.call(carlos.cookie, "PATCH", path, { name: "X" })).status,
    ).toBe(404);
    expect((await t.call(ana.cookie, "PATCH", path, {})).status).toBe(400);
  });

  test("the GM archives; nobody else can; an archived room is read-only", async () => {
    const room = await newRoom();
    await join(room.id, bea);
    const path = `/api/rooms/${room.id}`;
    expect((await t.call(bea.cookie, "POST", `${path}/archive`)).status).toBe(
      403,
    );
    expect(
      (await t.call(carlos.cookie, "POST", `${path}/archive`)).status,
    ).toBe(404);
    const done = await t.call(ana.cookie, "POST", `${path}/archive`);
    expect(await done.json()).toMatchObject({ archived: true });
    expect(
      (await t.call(ana.cookie, "PATCH", path, { name: "X" })).status,
    ).toBe(409);
  });
});

describe("members", () => {
  test("members list the room; outsiders cannot", async () => {
    const room = await newRoom();
    await join(room.id, bea);
    const path = `/api/rooms/${room.id}/members`;
    const asPlayer = await t.call(bea.cookie, "GET", path);
    expect(asPlayer.status).toBe(200);
    expect(
      ((await asPlayer.json()) as { role: string }[]).map((m) => m.role),
    ).toEqual(["gm", "player"]);
    expect((await t.call(carlos.cookie, "GET", path)).status).toBe(404);
  });

  test("the GM expels a player; a player cannot expel", async () => {
    const room = await newRoom();
    await join(room.id, bea);
    await join(room.id, carlos);
    const base = `/api/rooms/${room.id}/members`;
    expect(
      (await t.call(bea.cookie, "DELETE", `${base}/${carlos.id}`)).status,
    ).toBe(403);
    expect(
      (await t.call(ana.cookie, "DELETE", `${base}/${carlos.id}`)).status,
    ).toBe(200);
    expect(
      (await t.call(carlos.cookie, "GET", `/api/rooms/${room.id}`)).status,
    ).toBe(404);
    expect(
      (await t.call(ana.cookie, "DELETE", `${base}/${carlos.id}`)).status,
    ).toBe(404);
  });

  test("the only GM cannot be expelled", async () => {
    const room = await newRoom();
    const res = await t.call(
      ana.cookie,
      "DELETE",
      `/api/rooms/${room.id}/members/${ana.id}`,
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "last_gm" });
  });

  test("the GM hands over the role; the former GM becomes a player", async () => {
    const room = await newRoom();
    await join(room.id, bea);
    const path = `/api/rooms/${room.id}/transfer-gm`;
    expect(
      (await t.call(bea.cookie, "POST", path, { userId: bea.id })).status,
    ).toBe(403);
    expect(
      (await t.call(ana.cookie, "POST", path, { userId: carlos.id })).status,
    ).toBe(400);
    expect(
      (await t.call(ana.cookie, "POST", path, { userId: bea.id })).status,
    ).toBe(200);
    expect(await t.handle.rooms.getMemberRole(room.id, ana.id!)).toBe("player");
    expect(await t.handle.rooms.getMemberRole(room.id, bea.id!)).toBe("gm");
    expect(
      (
        await t.call(ana.cookie, "PATCH", `/api/rooms/${room.id}`, {
          name: "X",
        })
      ).status,
    ).toBe(403);
  });
});
