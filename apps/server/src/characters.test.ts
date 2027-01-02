import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { REFERENCE_CASES } from "../../../packages/system-dnd5e/src/reference-cases";
import { setRegistrationMode } from "./instance-settings";
import { createTestApp, ORIGIN, type TestApp } from "./test-helpers";

type Person = { cookie: string; id?: string };
let t: TestApp;
let gm: Person;
let ana: Person;
let bea: Person;
let outsider: Person;
let roomId: string;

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
});
afterEach(() => t.close());

interface Full {
  id: string;
  revision: number;
  status: string;
  data: {
    name: string;
    choices: { abilities: { rolled?: number[] } };
    state?: { coins: Record<string, number>; inventory: unknown[] };
  };
  sheet: { hitPoints: { total: number } };
  issues: unknown[];
}

const json = async <T>(res: Response) => (await res.json()) as T;

const fighter = REFERENCE_CASES.find((c) => c.classId === "fighter")!;

async function draft(owner: Person, inRoom = true) {
  const created = await json<{ id: string }>(
    await t.call(owner.cookie, "POST", "/api/characters", {
      roomId: inRoom ? roomId : null,
    }),
  );
  return created.id;
}

async function ready(owner: Person) {
  const id = await draft(owner);
  await t.call(owner.cookie, "PUT", `/api/characters/${id}`, {
    revision: 1,
    name: "Brida",
    notes: "secreto de Brida",
    choices: fighter.choices,
  });
  const res = await t.call(
    owner.cookie,
    "POST",
    `/api/characters/${id}/finish`,
    { revision: 2 },
  );
  expect(res.status).toBe(200);
  return json<Full>(res);
}

describe("create, edit and finish", () => {
  test("a draft lists what is missing and cannot be finished", async () => {
    const id = await draft(ana);
    const body = await json<Full>(
      await t.call(ana.cookie, "GET", `/api/characters/${id}`),
    );
    expect(body.status).toBe("draft");
    expect(body.issues.length).toBeGreaterThan(0);
    const res = await t.call(
      ana.cookie,
      "POST",
      `/api/characters/${id}/finish`,
      {
        revision: 1,
      },
    );
    expect(res.status).toBe(422);
  });

  test("finishing gives the starting equipment and the computed sheet", async () => {
    const body = await ready(ana);
    expect(body.status).toBe("ready");
    expect(body.sheet.hitPoints.total).toBe(12);
    expect(body.data.state?.coins).toEqual({ gp: 18 });
    expect(body.data.state?.inventory).toContainEqual(
      expect.objectContaining({ id: "chain-mail", equipped: true }),
    );
  });

  test("a stale revision is refused", async () => {
    const id = await draft(ana);
    const first = { revision: 1, name: "A" };
    expect(
      (await t.call(ana.cookie, "PUT", `/api/characters/${id}`, first)).status,
    ).toBe(200);
    expect(
      (await t.call(ana.cookie, "PUT", `/api/characters/${id}`, first)).status,
    ).toBe(409);
  });

  test("the client cannot set dice results or derived values", async () => {
    const id = await draft(ana);
    const url = `/api/characters/${id}`;
    const cheat = await t.call(ana.cookie, "PUT", url, {
      revision: 1,
      choices: {
        abilities: { base: {}, bonus: {}, rolled: [18, 18, 18, 18, 18, 18] },
      },
    });
    expect(
      (await json<Full>(cheat)).data.choices.abilities.rolled,
    ).toBeUndefined();
    const hp = await t.call(ana.cookie, "PUT", url, {
      revision: 2,
      hitPoints: 100,
    });
    expect(hp.status).toBe(400);
  });

  test("ability scores are rolled once, by the server", async () => {
    const id = await draft(ana);
    const url = `/api/characters/${id}/roll-abilities`;
    const body = await json<Full>(
      await t.call(ana.cookie, "POST", url, { revision: 1 }),
    );
    expect(body.data.choices.abilities.rolled).toHaveLength(6);
    expect(
      (await t.call(ana.cookie, "POST", url, { revision: 2 })).status,
    ).toBe(409);
  });

  test("duplicating gives a draft outside the room, without the state", async () => {
    const original = await ready(ana);
    const copy = await json<{ id: string }>(
      await t.call(
        ana.cookie,
        "POST",
        `/api/characters/${original.id}/duplicate`,
      ),
    );
    const body = await json<Full & { roomId: string | null }>(
      await t.call(ana.cookie, "GET", `/api/characters/${copy.id}`),
    );
    expect(body).toMatchObject({ status: "draft", roomId: null });
    expect(body.data.state).toBeUndefined();
    expect(body.data.name).toBe("Brida (copia)");
  });
});

describe("who sees what (PE-10)", () => {
  test("another player gets exactly name, class, portrait and rough health", async () => {
    const { id } = await ready(ana);
    const expected = {
      access: "summary",
      id,
      name: "Brida",
      className: "Guerrero",
      portrait: "sword",
      health: "healthy",
    };
    const one = await t.call(bea.cookie, "GET", `/api/characters/${id}`);
    expect(await one.json()).toEqual(expected);
    const list = await t.call(
      bea.cookie,
      "GET",
      `/api/rooms/${roomId}/characters`,
    );
    const text = await list.text();
    expect(JSON.parse(text)).toEqual([expected]);
    expect(text).not.toContain("secreto");
  });

  test("the game master sees the whole sheet and may edit it; it is logged", async () => {
    const { id, revision } = await ready(ana);
    const seen = await json<Full & { isOwner: boolean }>(
      await t.call(gm.cookie, "GET", `/api/characters/${id}`),
    );
    expect(seen.data.name).toBe("Brida");
    const res = await t.call(gm.cookie, "PUT", `/api/characters/${id}`, {
      revision,
      notes: "nota",
    });
    expect(res.status).toBe(200);
    expect((await t.handle.characters.listChanges(id))[0]?.userId).toBe(gm.id!);
  });

  test("others cannot edit, delete or copy", async () => {
    const { id, revision } = await ready(ana);
    const url = `/api/characters/${id}`;
    for (const [who, status] of [
      [bea, 403],
      [outsider, 404],
    ] as const) {
      const put = await t.call(who.cookie, "PUT", url, { revision, name: "x" });
      expect(put.status).toBe(status);
      expect((await t.call(who.cookie, "DELETE", url)).status).toBe(status);
      expect(
        (await t.call(who.cookie, "POST", `${url}/duplicate`)).status,
      ).toBe(status);
    }
    expect((await t.call(gm.cookie, "DELETE", url)).status).toBe(403);
    expect((await t.call(undefined, "GET", url)).status).toBe(401);
    expect((await t.call(ana.cookie, "DELETE", url)).status).toBe(204);
  });

  test("a draft is invisible to the other players", async () => {
    const id = await draft(ana);
    expect(
      (await t.call(bea.cookie, "GET", `/api/characters/${id}`)).status,
    ).toBe(404);
    const list = await t.call(
      bea.cookie,
      "GET",
      `/api/rooms/${roomId}/characters`,
    );
    expect(await list.json()).toEqual([]);
  });

  test("nobody can put a character in a room they do not belong to", async () => {
    const res = await t.call(outsider.cookie, "POST", "/api/characters", {
      roomId,
    });
    expect(res.status).toBe(404);
  });
});

describe("assistant", () => {
  test("shows the steps of a draft and fills it with the recommendations", async () => {
    const id = await draft(ana);
    const path = `/api/characters/${id}`;
    const view = await json<{ steps: unknown[]; fields: { id: string }[] }>(
      await t.call(ana.cookie, "GET", `${path}/assistant`),
    );
    expect(view.steps).toHaveLength(7);
    expect(view.fields.map((f) => f.id)).toContain("classId");

    const full = await json<Full>(
      await t.call(ana.cookie, "POST", `${path}/recommend`, { revision: 1 }),
    );
    expect(full.revision).toBe(2);
    // Only the name is left to the player.
    expect(full.issues).toEqual([
      expect.objectContaining({ field: "name", code: "missing" }),
    ]);
  });

  test("is for those who may edit the draft", async () => {
    const id = await draft(ana);
    const path = `/api/characters/${id}/assistant`;
    expect((await t.call(bea.cookie, "GET", path)).status).toBe(404);
    expect((await t.call(gm.cookie, "GET", path)).status).toBe(200);
    const done = await ready(ana);
    const res = await t.call(
      ana.cookie,
      "GET",
      `/api/characters/${done.id}/assistant`,
    );
    expect(res.status).toBe(409);
  });
});

describe("turn help", () => {
  interface Help {
    status: string;
    bonus: { id: string; rolls: { check: unknown; formula: string }[] }[];
  }

  test("is for those who have the whole sheet of a finished character", async () => {
    const pending = await draft(ana);
    expect(
      (await t.call(ana.cookie, "GET", `/api/characters/${pending}/turn`))
        .status,
    ).toBe(409);
    const path = `/api/characters/${(await ready(ana)).id}/turn`;
    // Another player sees only the summary of the character.
    expect((await t.call(bea.cookie, "GET", path)).status).toBe(403);
    expect((await t.call(outsider.cookie, "GET", path)).status).toBe(404);
    expect((await t.call(gm.cookie, "GET", path)).status).toBe(200);
    const help = await json<Help>(await t.call(ana.cookie, "GET", path));
    expect(help.status).toBe("ok");
    expect(help.bonus.map((o) => o.id)).toContain("feature:second-wind");
  });

  test("its rolls are thrown by the server", async () => {
    const { id } = await ready(ana);
    const help = await json<Help>(
      await t.call(ana.cookie, "GET", `/api/characters/${id}/turn`),
    );
    const wind = help.bonus.find((o) => o.id === "feature:second-wind")!;
    const res = await t.call(ana.cookie, "POST", "/api/rolls", {
      requestId: "turn-roll-1",
      characterId: id,
      check: wind.rolls[0]!.check,
    });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      formula: "1d10+1",
      label: { kind: "effect", id: "feature:second-wind" },
    });
    const missing = await t.call(ana.cookie, "POST", "/api/rolls", {
      requestId: "turn-roll-2",
      characterId: id,
      check: { kind: "effect", id: "spell:fire-bolt" },
    });
    expect(missing.status).toBe(404);
  });
});

describe("ready-made characters", () => {
  test("choosing one gives a finished copy of your own", async () => {
    const list = await json<{ classId: string }[]>(
      await t.call(ana.cookie, "GET", "/api/characters/pregenerated"),
    );
    expect(list).toHaveLength(12);
    const created = await t.call(
      ana.cookie,
      "POST",
      "/api/characters/pregenerated/wizard",
      { roomId },
    );
    expect(created.status).toBe(201);
    const { id } = await json<{ id: string }>(created);
    const full = await json<Full>(
      await t.call(ana.cookie, "GET", `/api/characters/${id}`),
    );
    expect(full.status).toBe("ready");
    expect(full.data.state?.inventory.length).toBeGreaterThan(0);
  });

  test("an unknown class or a foreign room is not found", async () => {
    const unknown = await t.call(
      ana.cookie,
      "POST",
      "/api/characters/pregenerated/nada",
      {},
    );
    expect(unknown.status).toBe(404);
    const foreign = await t.call(
      outsider.cookie,
      "POST",
      "/api/characters/pregenerated/wizard",
      { roomId },
    );
    expect(foreign.status).toBe(404);
  });
});

describe("playing", () => {
  type Played = Full & {
    canUndo: boolean;
    data: { state: { damage: number; tempHp: number } };
  };
  const play = (who: Person, id: string, revision: number, action: unknown) =>
    t.call(who.cookie, "POST", `/api/characters/${id}/play`, {
      revision,
      action,
    });

  test("damage is saved, can be undone once, and is logged", async () => {
    const sheet = await ready(ana);
    const hit = await json<Played>(
      await play(ana, sheet.id, sheet.revision, {
        type: "damage",
        amount: 4,
      }),
    );
    expect(hit.data.state.damage).toBe(4);
    expect(hit.canUndo).toBe(true);
    const undone = await t.call(
      ana.cookie,
      "POST",
      `/api/characters/${sheet.id}/undo`,
      { revision: hit.revision },
    );
    const back = await json<Played>(undone);
    expect(back.data.state.damage).toBe(0);
    expect(back.canUndo).toBe(false);
    const again = await t.call(
      ana.cookie,
      "POST",
      `/api/characters/${sheet.id}/undo`,
      { revision: back.revision },
    );
    expect(again.status).toBe(409);
  });

  test("undo does not take back what was written since the page was read", async () => {
    const sheet = await ready(ana);
    const mine = await json<Played>(
      await play(ana, sheet.id, sheet.revision, {
        type: "damage",
        amount: 1,
      }),
    );
    await play(gm, sheet.id, mine.revision, { type: "damage", amount: 2 });
    const stale = await t.call(
      ana.cookie,
      "POST",
      `/api/characters/${sheet.id}/undo`,
      { revision: mine.revision },
    );
    expect(stale.status).toBe(409);
  });

  describe("who may undo (D-65)", () => {
    const undo = (who: Person, id: string, revision: number) =>
      t.call(who.cookie, "POST", `/api/characters/${id}/undo`, { revision });
    const read = async (who: Person, id: string) =>
      json<Played>(await t.call(who.cookie, "GET", `/api/characters/${id}`));

    test("a player undoes their own change", async () => {
      const sheet = await ready(ana);
      const hit = await json<Played>(
        await play(ana, sheet.id, sheet.revision, {
          type: "damage",
          amount: 4,
        }),
      );
      const res = await undo(ana, sheet.id, hit.revision);
      expect(res.status).toBe(200);
      expect((await json<Played>(res)).data.state.damage).toBe(0);
    });

    test("a player cannot undo the game master's change", async () => {
      const sheet = await ready(ana);
      const hit = await json<Played>(
        await play(gm, sheet.id, sheet.revision, {
          type: "damage",
          amount: 3,
        }),
      );
      expect(hit.canUndo).toBe(true);
      const mine = await read(ana, sheet.id);
      expect(mine.canUndo).toBe(false);
      const res = await undo(ana, sheet.id, hit.revision);
      expect(res.status).toBe(403);
      expect(await json(res)).toEqual({ error: "forbidden" });
      const after = await read(ana, sheet.id);
      expect(after.revision).toBe(hit.revision);
      expect(after.data.state.damage).toBe(3);
    });

    test("the game master undoes a player's change", async () => {
      const sheet = await ready(ana);
      const hit = await json<Played>(
        await play(ana, sheet.id, sheet.revision, {
          type: "damage",
          amount: 5,
        }),
      );
      expect((await read(gm, sheet.id)).canUndo).toBe(true);
      const res = await undo(gm, sheet.id, hit.revision);
      expect(res.status).toBe(200);
      expect((await json<Played>(res)).data.state.damage).toBe(0);
    });

    test("a stale revision is a conflict, and others in the room or outside get nothing", async () => {
      const sheet = await ready(ana);
      const hit = await json<Played>(
        await play(ana, sheet.id, sheet.revision, {
          type: "damage",
          amount: 2,
        }),
      );
      expect((await undo(ana, sheet.id, hit.revision - 1)).status).toBe(409);
      // Another player of the room only sees a summary.
      expect((await undo(bea, sheet.id, hit.revision)).status).toBe(403);
      expect((await undo(outsider, sheet.id, hit.revision)).status).toBe(404);
      expect((await read(ana, sheet.id)).revision).toBe(hit.revision);
    });
  });

  test("a full inventory refuses one more, and the sheet still opens", async () => {
    const sheet = await ready(ana);
    const add = { type: "addItem", name: "Piedra", quantity: 1 };
    let { revision } = sheet;
    let res = await play(ana, sheet.id, revision, add);
    while (res.status === 200) {
      revision = (await json<Played>(res)).revision;
      res = await play(ana, sheet.id, revision, add);
    }
    expect(res.status).toBe(422);
    expect(await json(res)).toEqual({ error: "inventory_full" });
    const open = await t.call(ana.cookie, "GET", `/api/characters/${sheet.id}`);
    expect(open.status).toBe(200);
  });

  /** A write whose body is held back until `send` is called. */
  function held(who: Person, path: string, body: unknown) {
    let send = () => {};
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        send = () => {
          controller.enqueue(new TextEncoder().encode(JSON.stringify(body)));
          controller.close();
        };
      },
    });
    const response = Promise.resolve(
      t.app.request(path, {
        method: "PUT",
        headers: {
          origin: ORIGIN,
          cookie: who.cookie,
          "content-type": "application/json",
        },
        body: stream,
      }),
    );
    return { send: () => send(), response };
  }

  test("permissions and data are checked after a slow body arrives", async () => {
    const id = await draft(ana);
    const late = held(gm, `/api/characters/${id}`, {
      revision: 2,
      notes: "tarde",
    });
    await Bun.sleep(50);
    await t.handle.rooms.removeMember(roomId, gm.id!).catch(() => {});
    await t.handle.rooms.addMember(roomId, outsider.id!, "gm");
    await t.handle.rooms.removeMember(roomId, gm.id!);
    late.send();
    expect((await late.response).status).toBe(404);
  });

  test("the game master may; another player may not", async () => {
    const sheet = await ready(ana);
    const action = { type: "damage", amount: 1 };
    expect((await play(bea, sheet.id, sheet.revision, action)).status).toBe(
      403,
    );
    expect(
      (await play(outsider, sheet.id, sheet.revision, action)).status,
    ).toBe(404);
    expect((await play(gm, sheet.id, sheet.revision, action)).status).toBe(200);
  });

  test("a draft, a bad action and an impossible one are refused", async () => {
    const draftId = await draft(ana);
    const action = { type: "damage", amount: 1 };
    expect((await play(ana, draftId, 1, action)).status).toBe(409);
    const sheet = await ready(ana);
    const bad = await play(ana, sheet.id, sheet.revision, {
      type: "damage",
      amount: -5,
    });
    expect(bad.status).toBe(400);
    const down = await json<Played>(
      await play(ana, sheet.id, sheet.revision, {
        type: "damage",
        amount: 999,
      }),
    );
    const rest = await play(ana, sheet.id, down.revision, {
      type: "rest",
      kind: "long",
    });
    expect(rest.status).toBe(422);
  });
});

describe("moving between rooms", () => {
  test("the owner takes a sheet out of the room and back; others cannot", async () => {
    const sheet = await ready(ana);
    const move = (who: Person, revision: number, to: string | null) =>
      t.call(who.cookie, "PUT", `/api/characters/${sheet.id}/room`, {
        revision,
        roomId: to,
      });
    expect((await move(gm, sheet.revision, null)).status).toBe(403);
    const out = await move(ana, sheet.revision, null);
    expect(out.status).toBe(200);
    const { revision } = await json<Full>(out);
    expect((await move(ana, revision, roomId)).status).toBe(200);
  });
});
