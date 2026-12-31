import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { websocket } from "@hono/bun";
import { hashToken } from "@role-manager/db";
import { DISPLAY_COOKIE } from "./app";
import { createConnectionRegistry } from "./connections";
import { ORIGIN, createTestApp, type TestApp } from "./test-helpers";

/* The screen of the table shows the public rolls of its room, and only those (PA-5). */

let t: TestApp;
let server: ReturnType<typeof Bun.serve>;
let gm: { cookie: string; id?: string };
let roomId: string;
const sockets: WebSocket[] = [];

beforeEach(async () => {
  t = createTestApp(undefined, { connections: createConnectionRegistry() });
  server = Bun.serve({ port: 0, fetch: t.app.fetch, websocket });
  gm = await t.register("gm@example.com");
  roomId = await makeRoom("Mesa");
});

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.close();
  await server.stop(true);
  await t.close();
});

async function makeRoom(name: string) {
  const res = await t.call(gm.cookie, "POST", "/api/rooms", {
    name,
    systemId: "dnd5e",
  });
  return ((await res.json()) as { id: string }).id;
}

/** A paired screen of `room`, with its socket open and what it was told. */
async function screen(room: string, credential: string) {
  const display = await t.handle.displays.create({
    roomId: room,
    label: "Tele",
    credentialHash: hashToken(credential),
  });
  const cookie = `${DISPLAY_COOKIE}=${credential}`;
  const heard: { type: string; rollId?: string }[] = [];
  const socket = new WebSocket(`ws://localhost:${server.port}/ws/display`, {
    headers: { cookie, origin: ORIGIN },
  } as unknown as string[]);
  sockets.push(socket);
  socket.onmessage = (event) => heard.push(JSON.parse(String(event.data)));
  await until(() => heard.length > 0);
  return {
    display,
    cookie,
    rolls: () => heard.filter((m) => m.type === "roll.new"),
  };
}

async function until(done: () => boolean) {
  for (let i = 0; i < 200 && !done(); i++) await Bun.sleep(10);
  expect(done()).toBe(true);
}

const throwDice = async (room: string, requestId: string, hidden = false) => {
  const res = await t.call(gm.cookie, "POST", "/api/rolls", {
    requestId,
    roomId: room,
    formula: "1d20+3",
    hidden,
  });
  expect(res.status).toBe(201);
  return (await res.json()) as { id: string; total: number };
};

const tableRolls = (cookie: string) =>
  t.app.request("/api/displays/rolls", { headers: { cookie } });

describe("rolls on the screen of the table", () => {
  test("a public roll is announced and read; a hidden one is neither until revealed", async () => {
    const tv = await screen(roomId, "a".repeat(43));
    const secret = await throwDice(roomId, "secret-roll-1", true);
    const open = await throwDice(roomId, "public-roll-1");
    await until(() => tv.rolls().length === 1);
    expect(tv.rolls()[0]?.rollId).toBe(open.id);

    const list = (await (await tableRolls(tv.cookie)).json()) as object[];
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: open.id,
      formula: "1d20+3",
      modifier: 3,
      total: open.total,
    });
    expect(Object.keys(list[0]!).sort()).toEqual(
      ["dice", "formula", "id", "mode", "modifier", "name", "total"]
        .concat("natural" in list[0]! ? ["natural"] : [])
        .sort(),
    );

    const reveal = await t.call(
      gm.cookie,
      "POST",
      `/api/rooms/${roomId}/rolls/${secret.id}/reveal`,
    );
    expect(reveal.status).toBe(201);
    await until(() => tv.rolls().length === 2);
    expect(await (await tableRolls(tv.cookie)).json()).toHaveLength(2);
  });

  test("a screen hears nothing of another room", async () => {
    const other = await makeRoom("Otra");
    const tv = await screen(roomId, "b".repeat(43));
    await throwDice(other, "other-room-1");
    const own = await throwDice(roomId, "own-room-001");
    await until(() => tv.rolls().length === 1);
    expect(tv.rolls()[0]?.rollId).toBe(own.id);
    expect(await (await tableRolls(tv.cookie)).json()).toHaveLength(1);
  });

  test("without a live credential there is nothing to read", async () => {
    expect((await tableRolls("")).status).toBe(401);
    expect((await tableRolls(gm.cookie)).status).toBe(401);
    const tv = await screen(roomId, "c".repeat(43));
    await t.handle.displays.revoke(tv.display.id);
    expect((await tableRolls(tv.cookie)).status).toBe(401);
  });
});
