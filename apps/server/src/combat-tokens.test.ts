import { websocket } from "@hono/bun";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { GmCombatView, PublicCombatView } from "@role-manager/protocol";
import { setRegistrationMode } from "./instance-settings";
import { createTestApp, ORIGIN, type TestApp } from "./test-helpers";

// Combat and board together (D-93): the tokens of the enemies are their face on the map,
// and the table only has in the turn order the enemies it sees there.

type Person = { cookie: string; id?: string };
type Message = Record<string, unknown> & { type: string };
type Client = Awaited<ReturnType<typeof member>>;

let t: TestApp;
let server: ReturnType<typeof Bun.serve>;
let gm: Person;
let ana: Person;
let roomId: string;
let requests = 0;
const sockets: WebSocket[] = [];

const json = async <T>(res: Response) => (await res.json()) as T;

beforeEach(async () => {
  t = createTestApp();
  server = Bun.serve({ port: 0, fetch: t.app.fetch, websocket });
  gm = await t.register("gm@example.com");
  await setRegistrationMode(t.handle.settings, "open");
  ana = await t.register("ana@example.com");
  const room = await t.call(gm.cookie, "POST", "/api/rooms", {
    name: "Mesa",
    systemId: "dnd5e",
  });
  roomId = (await json<{ id: string }>(room)).id;
  await t.handle.rooms.addMember(roomId, ana.id!, "player");
});
afterEach(async () => {
  for (const ws of sockets.splice(0)) ws.close();
  await server.stop(true);
  await t.close();
});

/** A member's socket, watching the room and its board. */
async function member(who: Person) {
  const ws = new WebSocket(`ws://localhost:${server.port}/ws`, {
    headers: { origin: ORIGIN, cookie: who.cookie },
  } as never);
  sockets.push(ws);
  const messages: Message[] = [];
  ws.onmessage = (event) => {
    messages.push(JSON.parse(String(event.data)) as Message);
  };
  await new Promise((resolve) => (ws.onopen = resolve));
  const until = async (match: (m: Message) => boolean, what: string) => {
    for (let i = 0; i < 400; i++) {
      const found = messages.find(match);
      if (found) return found;
      await Bun.sleep(5);
    }
    throw new Error(`timed out waiting for ${what}`);
  };
  const client = {
    messages,
    until,
    send(message: Record<string, unknown>) {
      ws.send(JSON.stringify(message));
    },
  };
  client.send({ type: "room.subscribe", roomId });
  await until(
    (m) => ["scene.shown", "scene.snapshot", "board.empty"].includes(m.type),
    "the board",
  );
  return client;
}

/** Sends a board intent and waits for the server to accept it. */
async function intent(master: Client, body: Record<string, unknown>) {
  const requestId = `req-${++requests}`.padEnd(8, "0");
  master.send({ roomId, ...body, requestId });
  const answer = await master.until(
    (m) =>
      (m.type === "board.accepted" || m.type === "board.rejected") &&
      m.requestId === requestId,
    "an answer",
  );
  expect(answer.type).toBe("board.accepted");
  return answer;
}

const tokens = (sceneId: string) => t.handle.scenes.listTokens(sceneId);
const revision = async (sceneId: string) =>
  (await t.handle.scenes.get(sceneId))!.revision;

async function onScene(
  master: Client,
  sceneId: string,
  body: Record<string, unknown>,
) {
  return intent(master, {
    sceneId,
    expectedRevision: await revision(sceneId),
    ...body,
  });
}

async function newScene(master: Client, extra: Record<string, unknown> = {}) {
  const answer = await intent(master, {
    type: "scene.create",
    name: "Cueva",
    ...extra,
  });
  return answer.sceneId as string;
}

async function showScene(master: Client, sceneId: string | null) {
  master.send({
    type: "scene.show",
    roomId,
    sceneId,
    requestId: `show-${++requests}`.padEnd(8, "0"),
  });
  await master.until(
    (m) => m.type === "scene.shown" && m.sceneId === sceneId,
    "the scene on the table",
  );
  await Bun.sleep(100);
}

const url = () => `/api/rooms/${roomId}/combat`;
async function act(body: Record<string, unknown>): Promise<GmCombatView> {
  const res = await t.call(gm.cookie, "POST", url(), body);
  expect(res.status).toBe(200);
  return (await json<{ combat: GmCombatView }>(res)).combat;
}
const view = async <V = GmCombatView>(who: Person) =>
  (await json<{ combat: V | null }>(await t.call(who.cookie, "GET", url())))
    .combat;
const turnNames = async () =>
  (await view<PublicCombatView>(ana))?.combatants.map((c) => c.name) ?? [];

const addGoblins = (sceneId: string, count = 2, extra = {}) =>
  act({
    type: "addMonsters",
    monsterId: "guerrero-goblin",
    count,
    hidden: false,
    place: { sceneId, x: 350, y: 350 },
    ...extra,
  });

describe("enemies and their tokens", () => {
  test("they come with their tokens, and the table hears of them when it sees the map", async () => {
    const master = await member(gm);
    const player = await member(ana);
    const sceneId = await newScene(master);

    const added = await addGoblins(sceneId);
    expect(added.combatants.map((c) => [c.name, c.hidden])).toEqual([
      ["Guerrero goblin (A)", true],
      ["Guerrero goblin (B)", true],
    ]);
    const placed = await tokens(sceneId);
    expect(placed.map((x) => [x.name, x.width, x.hidden])).toEqual([
      ["Guerrero goblin (A)", 70, false],
      ["Guerrero goblin (B)", 70, false],
    ]);
    expect(placed[0]!.x === placed[1]!.x && placed[0]!.y === placed[1]!.y).toBe(
      false,
    );
    expect(added.combatants[0]!.token).toEqual({
      sceneId,
      tokenId: placed[0]!.id,
      hidden: false,
    });
    // The game master's board got them without asking.
    await master.until((m) => m.type === "token.created", "the tokens");
    // The scene is not on the television: the table has nothing to count.
    expect(await view(ana)).toBeNull();

    await showScene(master, sceneId);
    expect(await turnNames()).toEqual([
      "Guerrero goblin 1",
      "Guerrero goblin 2",
    ]);
    const table = await view<PublicCombatView>(ana);
    expect(table!.combatants.map((c) => c.tokenIds)).toEqual(
      placed.map((x) => [x.id]),
    );
    const snapshot = player.messages.findLast(
      (m) => m.type === "scene.snapshot",
    );
    expect(JSON.stringify(snapshot)).toContain("Guerrero goblin 2");
    // The letters are the game master's: the table never read one.
    expect(JSON.stringify(player.messages)).not.toContain("goblin (");
    expect((await tokens(sceneId)).map((x) => x.name)).toEqual([
      "Guerrero goblin 1",
      "Guerrero goblin 2",
    ]);

    await showScene(master, null);
    expect(await view(ana)).toBeNull();
  });

  test("hiding the token and hiding the creature are one thing", async () => {
    const master = await member(gm);
    const player = await member(ana);
    const sceneId = await newScene(master);
    await showScene(master, sceneId);
    const added = await addGoblins(sceneId);
    const [first] = added.combatants;
    const [token] = await tokens(sceneId);
    expect(await turnNames()).toHaveLength(2);

    // From the board.
    await onScene(master, sceneId, {
      type: "token.update",
      tokenId: token!.id,
      hidden: true,
    });
    expect(await turnNames()).toEqual(["Guerrero goblin 2"]);
    expect((await view(gm))!.combatants[0]).toMatchObject({
      hidden: true,
      token: { hidden: true },
    });

    // And from the combat.
    await act({ type: "update", id: first!.id, hidden: false });
    expect((await tokens(sceneId))[0]!.hidden).toBe(false);
    expect(await turnNames()).toHaveLength(2);
    await act({ type: "update", id: first!.id, hidden: true });
    await player.until(
      (m) => m.type === "token.removed" && m.tokenId === token!.id,
      "the token gone from the table",
    );
    expect(await turnNames()).toEqual(["Guerrero goblin 2"]);
  });

  test("a token taken off the map leaves the creature in the fight, and it can be put back", async () => {
    const master = await member(gm);
    const sceneId = await newScene(master);
    await showScene(master, sceneId);
    const added = await addGoblins(sceneId);
    const [token] = await tokens(sceneId);

    await onScene(master, sceneId, {
      type: "token.remove",
      tokenId: token!.id,
    });
    expect((await view(gm))!.combatants[0]!.token).toBeUndefined();
    // The table goes on as it was.
    expect(await turnNames()).toHaveLength(2);

    const placed = await act({
      type: "place",
      id: added.combatants[0]!.id,
      place: { sceneId, x: 350, y: 350 },
    });
    expect(placed.combatants[0]!.token).toBeDefined();
    expect((await tokens(sceneId)).map((x) => x.name).sort()).toEqual([
      "Guerrero goblin 1",
      "Guerrero goblin 2",
    ]);
  });

  test("undoing the removal of a token gives it back to its creature", async () => {
    const master = await member(gm);
    const sceneId = await newScene(master);
    await addGoblins(sceneId, 1);
    const [token] = await tokens(sceneId);
    await onScene(master, sceneId, {
      type: "token.remove",
      tokenId: token!.id,
    });
    const { x, y, width, height, name, color, monsterId } = token!;
    await onScene(master, sceneId, {
      type: "token.add",
      x,
      y,
      width,
      height,
      name,
      color,
      hidden: false,
      monsterId,
    });
    const [back] = await tokens(sceneId);
    expect((await view(gm))!.combatants[0]!.token?.tokenId).toBe(back!.id);
  });

  test("the token goes to another map with its creature", async () => {
    const master = await member(gm);
    const first = await newScene(master);
    const second = await newScene(master);
    const added = await addGoblins(first, 1);
    await act({
      type: "place",
      id: added.combatants[0]!.id,
      place: { sceneId: second, x: 0, y: 0 },
    });
    expect(await tokens(first)).toEqual([]);
    expect(await tokens(second)).toHaveLength(1);
  });

  test("removing the creature takes its token, and ending can take them all", async () => {
    const master = await member(gm);
    const sceneId = await newScene(master);
    const added = await addGoblins(sceneId, 3);
    await act({ type: "remove", id: added.combatants[0]!.id });
    expect(await tokens(sceneId)).toHaveLength(2);
    await act({ type: "end", removeTokens: true });
    expect(await tokens(sceneId)).toEqual([]);
  });

  test("tokens kept after the fight lose the letters of the game master", async () => {
    const master = await member(gm);
    const sceneId = await newScene(master);
    await addGoblins(sceneId, 2);
    await act({ type: "end" });
    expect((await tokens(sceneId)).map((x) => x.name)).toEqual([
      "Guerrero goblin",
      "Guerrero goblin",
    ]);
  });

  test("a scene of another room takes no token", async () => {
    const res = await t.call(gm.cookie, "POST", url(), {
      type: "addMonsters",
      monsterId: "guerrero-goblin",
      count: 1,
      hidden: false,
      place: { sceneId: "not-a-scene-of-this-room", x: 0, y: 0 },
    });
    expect(res.status).toBe(404);
    expect(await view(gm)).toBeNull();
  });

  test("in a dungeon, whoever is in the dark is not in the table's turns", async () => {
    const master = await member(gm);
    const sceneId = await newScene(master, {
      dungeon: {
        name: "Cripta",
        width: 12,
        height: 5,
        areas: [
          {
            id: 0,
            kind: "room",
            number: 1,
            title: "Entrada",
            note: "",
            rects: [[1, 1, 3, 3]],
          },
          {
            id: 1,
            kind: "room",
            number: 2,
            title: "Osario",
            note: "",
            rects: [[5, 1, 3, 3]],
          },
        ],
        doors: [{ id: 0, x: 4, y: 2, axis: "x", kind: "locked" }],
        stairs: [{ x: 1, y: 1, axis: "x", down: false }],
        traps: [],
        props: [],
      },
    });
    await showScene(master, sceneId);
    // Behind the closed door (cells of 50).
    await addGoblins(sceneId, 1, { place: { sceneId, x: 325, y: 125 } });
    expect(await view(ana)).toBeNull();

    const player = await member(ana);
    await onScene(master, sceneId, {
      type: "dungeon.set",
      change: { kind: "door", doorId: 0, open: true },
    });
    const born = await player.until(
      (m) => m.type === "token.created",
      "the monster",
    );
    expect((born.token as { name: string }).name).toBe("Guerrero goblin");
    await player.until((m) => m.type === "combat.changed", "the turn order");
    expect(await turnNames()).toEqual(["Guerrero goblin"]);

    // Covered again, it leaves the turns.
    await onScene(master, sceneId, {
      type: "dungeon.set",
      change: { kind: "area", areaId: 1, revealed: false },
    });
    expect(await view(ana)).toBeNull();
  });

  const prepare = (sceneId: string, extra = {}) =>
    act({
      type: "prepareMonsters",
      monsterId: "guerrero-goblin",
      count: 2,
      hidden: true,
      place: { sceneId, x: 350, y: 350 },
      ...extra,
    });

  test("an encounter left ready joins the fight with one action", async () => {
    const master = await member(gm);
    const sceneId = await newScene(master);
    const created = await t.call(
      ana.cookie,
      "POST",
      "/api/characters/pregenerated/rogue",
      { roomId },
    );
    const characterId = (await json<{ id: string }>(created)).id;

    expect(await prepare(sceneId)).toBeNull();
    expect((await tokens(sceneId)).map((x) => [x.name, x.hidden])).toEqual([
      ["Guerrero goblin (A)", true],
      ["Guerrero goblin (B)", true],
    ]);
    await showScene(master, sceneId);
    expect(await view(ana)).toBeNull();

    const combat = await act({
      type: "addFromScene",
      sceneId,
      characters: true,
      reveal: true,
    });
    expect(combat.combatants.map((c) => c.characterId ?? c.name)).toEqual([
      characterId,
      "Guerrero goblin 1",
      "Guerrero goblin 2",
    ]);
    expect(await turnNames()).toHaveLength(3);
    expect((await tokens(sceneId)).map((x) => x.name).sort()).toEqual([
      "Guerrero goblin 1",
      "Guerrero goblin 2",
    ]);

    // There is nobody else waiting on that map.
    const again = await t.call(gm.cookie, "POST", url(), {
      type: "addFromScene",
      sceneId,
    });
    expect(again.status).toBe(404);
  });

  test("only the chosen ones join, and they keep their letter", async () => {
    const master = await member(gm);
    const sceneId = await newScene(master);
    await prepare(sceneId, { count: 3 });
    const [, b] = await tokens(sceneId);

    const first = await act({
      type: "addFromScene",
      sceneId,
      tokenIds: [b!.id],
    });
    expect(first.combatants.map((c) => c.name)).toEqual([
      "Guerrero goblin (B)",
    ]);
    // The others are still waiting, and come as reinforcements.
    const all = await act({ type: "addFromScene", sceneId });
    expect(all.combatants.map((c) => c.name).sort()).toEqual([
      "Guerrero goblin (A)",
      "Guerrero goblin (B)",
      "Guerrero goblin (C)",
    ]);
    expect((await tokens(sceneId)).map((x) => x.name)).toEqual([
      "Guerrero goblin (A)",
      "Guerrero goblin (B)",
      "Guerrero goblin (C)",
    ]);
  });

  test("brought in without showing them, the table learns nothing", async () => {
    const master = await member(gm);
    const sceneId = await newScene(master);
    await showScene(master, sceneId);
    await prepare(sceneId);
    const combat = await act({ type: "addFromScene", sceneId });
    expect(combat.combatants.map((c) => [c.name, c.hidden])).toEqual([
      ["Guerrero goblin (A)", true],
      ["Guerrero goblin (B)", true],
    ]);
    expect(await view(ana)).toBeNull();
  });

  test("the table never gets the letters nor the creature of a token", async () => {
    const master = await member(gm);
    const sceneId = await newScene(master);
    await addGoblins(sceneId, 2, { hidden: true });
    await showScene(master, sceneId);
    const player = await member(ana);
    const [token] = await tokens(sceneId);
    expect(token!.name).toBe("Guerrero goblin (A)");
    await onScene(master, sceneId, {
      type: "token.update",
      tokenId: token!.id,
      hidden: false,
    });
    await player.until((m) => m.type === "token.created", "the monster");
    const heard = JSON.stringify(player.messages);
    expect(heard).not.toContain("(A)");
    expect(heard).not.toContain("guerrero-goblin");
  });

  test("a character's token is marked for the table while they fight", async () => {
    const master = await member(gm);
    const sceneId = await newScene(master);
    await showScene(master, sceneId);
    const created = await t.call(
      ana.cookie,
      "POST",
      "/api/characters/pregenerated/rogue",
      { roomId },
    );
    const characterId = (await json<{ id: string }>(created)).id;
    await act({ type: "addCharacters", characterIds: [characterId] });
    await onScene(master, sceneId, {
      type: "token.add",
      x: 0,
      y: 0,
      width: 70,
      height: 70,
      name: "Sombra",
      color: "#2563eb",
      characterId,
    });
    const [token] = await tokens(sceneId);
    const table = await view<PublicCombatView>(ana);
    expect(table!.combatants[0]!.tokenIds).toEqual([token!.id]);
    expect(token!.name).toBe("Sombra");
  });
});
