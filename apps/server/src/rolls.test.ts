import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { setRegistrationMode } from "./instance-settings";
import { createTestApp, type TestApp } from "./test-helpers";

type Person = { cookie: string; id?: string };
let t: TestApp;
let gm: Person;
let ana: Person;
let bea: Person;
let outsider: Person;
let roomId: string;
let characterId: string;

beforeEach(async () => {
  t = createTestApp();
  gm = await t.register("gm@example.com");
  await setRegistrationMode(t.handle.settings, "open");
  ana = await t.register("ana@example.com");
  bea = await t.register("bea@example.com");
  outsider = await t.register("fuera@example.com");
  const room = await t.call(gm.cookie, "POST", "/api/rooms", {
    name: "Mesa",
    systemId: "dnd5e",
  });
  roomId = ((await room.json()) as { id: string }).id;
  await t.handle.rooms.addMember(roomId, ana.id!, "player");
  await t.handle.rooms.addMember(roomId, bea.id!, "player");
  const created = await t.call(
    ana.cookie,
    "POST",
    "/api/characters/pregenerated/rogue",
    { roomId },
  );
  characterId = ((await created.json()) as { id: string }).id;
});
afterEach(() => t.close());

interface Roll {
  id: string;
  total: number;
  hidden: boolean;
  revealed: boolean;
  mine: boolean;
  formula: string;
  characterName?: string;
  parts: { value: number; source: string }[];
  terms: {
    kind: string;
    dice?: { value: number; kept: boolean }[];
  }[];
}

const json = async <T>(res: Response) => (await res.json()) as T;
let requests = 0;
const requestId = () => `request-${++requests}`;
const roll = (who: Person, body: Record<string, unknown>) =>
  t.call(who.cookie, "POST", "/api/rolls", {
    requestId: requestId(),
    ...body,
  });
const history = async (who: Person) =>
  json<Roll[]>(await t.call(who.cookie, "GET", `/api/rooms/${roomId}/rolls`));
const stealth = () => ({
  characterId,
  check: { kind: "skill", id: "stealth" },
});

describe("rolling", () => {
  test("from the sheet, the server puts the modifiers", async () => {
    const res = await roll(ana, stealth());
    expect(res.status).toBe(201);
    const made = await json<Roll>(res);
    const die = made.terms[0]!.dice![0]!.value;
    const modifiers = made.parts.reduce((sum, p) => sum + p.value, 0);
    expect(made.total).toBe(die + modifiers);
    expect(modifiers).toBeGreaterThan(0);
    expect(made.characterName).toBe("Nix");
    expect(await history(bea)).toEqual([
      expect.objectContaining({ id: made.id, mine: false }),
    ]);
  });

  test("advantage keeps both dice and marks the discarded one", async () => {
    const made = await json<Roll>(
      await roll(ana, { ...stealth(), mode: "advantage" }),
    );
    const dice = made.terms[0]!.dice!;
    expect(dice.map((d) => d.kept).sort()).toEqual([false, true]);
  });

  test("a free formula, and a bad one", async () => {
    const ok = await roll(bea, { roomId, formula: "2d6+3" });
    expect(ok.status).toBe(201);
    const bad = await roll(bea, { roomId, formula: "2d7" });
    expect(bad.status).toBe(400);
    expect(await json(bad)).toEqual({ error: "faces" });
  });

  test("the colour of the dice travels with the roll, and only a known one", async () => {
    const made = await roll(bea, { roomId, formula: "1d6", color: "red" });
    expect(await json(made)).toMatchObject({ color: "red" });
    const bad = await roll(bea, { roomId, formula: "1d6", color: "#000" });
    expect(bad.status).toBe(400);
  });

  test("a request id cannot be reused for something else, nor pose as a reveal", async () => {
    const body = { requestId: "one-single-request", roomId, formula: "1d20" };
    await t.call(bea.cookie, "POST", "/api/rolls", body);
    const other = { ...body, formula: "1d4+100" };
    expect((await t.call(bea.cookie, "POST", "/api/rolls", other)).status).toBe(
      409,
    );
    const posing = { ...body, requestId: "reveal:whatever" };
    expect(
      (await t.call(bea.cookie, "POST", "/api/rolls", posing)).status,
    ).toBe(400);
  });

  test("retrying a request does not throw again", async () => {
    const body = { requestId: "the-same-request", roomId, formula: "1d100" };
    const first = await t.call(bea.cookie, "POST", "/api/rolls", body);
    const retry = await t.call(bea.cookie, "POST", "/api/rolls", body);
    expect(first.status).toBe(201);
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual(await first.json());
    expect(await history(bea)).toHaveLength(1);
  });

  test("a sheet outside any room is rolled but not kept", async () => {
    const created = await t.call(
      ana.cookie,
      "POST",
      "/api/characters/pregenerated/bard",
      {},
    );
    const { id } = await json<{ id: string }>(created);
    const res = await roll(ana, {
      characterId: id,
      check: { kind: "initiative" },
    });
    expect(res.status).toBe(201);
    expect(await history(ana)).toEqual([]);
  });

  test("nobody rolls with another's sheet or in another's room", async () => {
    expect((await roll(bea, stealth())).status).toBe(404);
    expect((await roll(outsider, { roomId, formula: "1d20" })).status).toBe(
      404,
    );
    const other = await t.call(
      outsider.cookie,
      "GET",
      `/api/rooms/${roomId}/rolls`,
    );
    expect(other.status).toBe(404);
    // The game master may roll for a player.
    expect((await roll(gm, stealth())).status).toBe(201);
  });
});

describe("hidden rolls of the game master", () => {
  test("a player gets nothing, not even a gap", async () => {
    await roll(ana, { roomId, formula: "1d20" });
    const before = await t.call(
      ana.cookie,
      "GET",
      `/api/rooms/${roomId}/rolls`,
    );
    const seen = await before.text();
    const secret = await roll(gm, { roomId, formula: "1d20+7", hidden: true });
    expect(secret.status).toBe(201);
    const after = await t.call(ana.cookie, "GET", `/api/rooms/${roomId}/rolls`);
    // Byte for byte the same: no entry, no number, no timestamp that changed.
    expect(await after.text()).toBe(seen);
    expect(await history(gm)).toHaveLength(2);
  });

  test("only the game master may hide a roll or reveal it", async () => {
    expect(
      (await roll(ana, { roomId, formula: "1d20", hidden: true })).status,
    ).toBe(403);
    const secret = await json<Roll>(
      await roll(gm, { roomId, formula: "1d20", hidden: true }),
    );
    const path = `/api/rooms/${roomId}/rolls/${secret.id}/reveal`;
    expect((await t.call(ana.cookie, "POST", path)).status).toBe(403);

    const shown = await t.call(gm.cookie, "POST", path);
    expect(shown.status).toBe(201);
    const again = await t.call(gm.cookie, "POST", path);
    expect(again.status).toBe(200);
    const list = await history(ana);
    expect(list).toHaveLength(1);
    // A new roll: the players get neither the hidden one's id nor anything about it.
    expect(list[0]!.id).not.toBe(secret.id);
    expect(list[0]).toMatchObject({
      total: secret.total,
      hidden: false,
      revealed: false,
    });
  });
});
