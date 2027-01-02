import { websocket } from "@hono/bun";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { GmCombatView, PublicCombatView } from "@role-manager/protocol";
import { criticalFormula } from "@role-manager/system-dnd5e";
import { loadBestiary } from "@role-manager/system-dnd5e/content";
import { parseFormula } from "@role-manager/core";
import { setRegistrationMode } from "./instance-settings";
import { createTestApp, ORIGIN, type TestApp } from "./test-helpers";

type Person = { cookie: string; id?: string };
let t: TestApp;
let server: ReturnType<typeof Bun.serve>;
let gm: Person;
let ana: Person;
let bea: Person;
let outsider: Person;
let roomId: string;
let nix: string;
const sockets: WebSocket[] = [];

const json = async <T>(res: Response) => (await res.json()) as T;

beforeEach(async () => {
  t = createTestApp();
  server = Bun.serve({ port: 0, fetch: t.app.fetch, websocket });
  gm = await t.register("gm@example.com");
  await setRegistrationMode(t.handle.settings, "open");
  ana = await t.register("ana@example.com");
  bea = await t.register("bea@example.com");
  outsider = await t.register("fuera@example.com");
  const room = await t.call(gm.cookie, "POST", "/api/rooms", {
    name: "Mesa",
    systemId: "dnd5e",
  });
  roomId = (await json<{ id: string }>(room)).id;
  await t.handle.rooms.addMember(roomId, ana.id!, "player");
  await t.handle.rooms.addMember(roomId, bea.id!, "player");
  const created = await t.call(
    ana.cookie,
    "POST",
    "/api/characters/pregenerated/rogue",
    { roomId },
  );
  nix = (await json<{ id: string }>(created)).id;
});
afterEach(async () => {
  for (const ws of sockets.splice(0)) ws.close();
  await server.stop(true);
  await t.close();
});

const url = () => `/api/rooms/${roomId}/combat`;
const act = (who: Person, body: Record<string, unknown>) =>
  t.call(who.cookie, "POST", url(), body);
async function done(body: Record<string, unknown>): Promise<GmCombatView> {
  const res = await act(gm, body);
  expect(res.status).toBe(200);
  return (await json<{ combat: GmCombatView }>(res)).combat;
}
const view = async <V = GmCombatView>(who: Person) =>
  (await json<{ combat: V | null }>(await t.call(who.cookie, "GET", url())))
    .combat;
const table = (who: Person) => view<PublicCombatView>(who);

const goblin = loadBestiary().find((m) => m.id === "guerrero-goblin")!;
const addGoblins = (count: number, hidden = false) =>
  done({ type: "addMonsters", monsterId: goblin.id, count, hidden });
const addNix = () => done({ type: "addCharacters", characterIds: [nix] });
const named = (combat: GmCombatView, name: string) =>
  combat.combatants.find((c) => c.name === name)!;

/** Nix and a goblin, with initiative, on the first turn. */
async function fight() {
  await addNix();
  const added = await addGoblins(1);
  await done({
    type: "setInitiative",
    id: named(added, "Nix").id,
    value: 20,
  });
  await done({
    type: "setInitiative",
    id: named(added, goblin.name.es).id,
    value: 5,
  });
  return done({ type: "start" });
}

/** The `combat.changed` a member hears on the room socket. */
async function listen(who: Person) {
  const ws = new WebSocket(`ws://localhost:${server.port}/ws`, {
    headers: { origin: ORIGIN, cookie: who.cookie },
  } as never);
  sockets.push(ws);
  const types: string[] = [];
  const subscribed = new Promise<void>((resolve) => {
    ws.onmessage = (event) => {
      const { type } = JSON.parse(event.data as string) as { type: string };
      if (type === "room.subscribed") resolve();
      types.push(type);
    };
  });
  await new Promise((resolve) => (ws.onopen = resolve));
  ws.send(JSON.stringify({ type: "room.subscribe", roomId }));
  await subscribed;
  return {
    /** How many arrived, after giving the socket time to deliver. */
    async changes() {
      await Bun.sleep(100);
      return types.filter((type) => type === "combat.changed").length;
    },
  };
}

describe("who may do what", () => {
  test("only the master changes the combat and reads the bestiary", async () => {
    expect((await act(ana, { type: "end" })).status).toBe(403);
    expect((await act(outsider, { type: "end" })).status).toBe(404);
    const bestiary = `/api/rooms/${roomId}/bestiary`;
    expect((await t.call(ana.cookie, "GET", bestiary)).status).toBe(403);
    expect((await t.call(outsider.cookie, "GET", bestiary)).status).toBe(404);
    const list = await json<{ id: string }[]>(
      await t.call(gm.cookie, "GET", bestiary),
    );
    expect(list).toHaveLength(330);
    const one = `${bestiary}/${goblin.id}`;
    expect((await t.call(ana.cookie, "GET", one)).status).toBe(403);
    expect((await t.call(gm.cookie, "GET", one)).status).toBe(200);
    expect((await t.call(outsider.cookie, "GET", url())).status).toBe(404);
  });

  test("a player cannot roll with a stat block", async () => {
    const started = await fight();
    const res = await t.call(ana.cookie, "POST", `${url()}/roll`, {
      requestId: "a-player-request",
      combatantId: named(started, goblin.name.es).id,
      roll: { kind: "save", ability: "dex" },
    });
    expect(res.status).toBe(403);
  });

  test("rejects what does not exist", async () => {
    const missing = [
      { type: "addMonsters", monsterId: "nadie", count: 1, hidden: false },
      { type: "addCharacters", characterIds: ["nadie"] },
      { type: "remove", id: "nadie" },
      { type: "damage", id: "nadie", amount: 1 },
    ];
    for (const body of missing) {
      expect((await act(gm, body)).status).toBe(404);
    }
    expect(
      (await act(gm, { type: "damage", id: "x", amount: -1 })).status,
    ).toBe(400);
  });
});

describe("running a fight", () => {
  test("initiative: one roll for identical creatures, none overwritten", async () => {
    await addNix();
    const added = await addGoblins(3);
    const id = named(added, "Nix").id;
    await done({ type: "setInitiative", id, value: 30 });
    expect((await act(gm, { type: "start" })).status).toBe(422);
    const rolled = await done({ type: "rollInitiative", scope: "all" });
    const values = rolled.combatants
      .filter((c) => c.kind === "monster")
      .map((c) => c.initiative!);
    expect(new Set(values).size).toBe(1);
    expect(values[0]! - goblin.initiative.bonus).toBeGreaterThanOrEqual(1);
    expect(values[0]! - goblin.initiative.bonus).toBeLessThanOrEqual(20);
    expect(named(rolled, "Nix").initiative).toBe(30);
    expect((await done({ type: "start" })).turnId).toBe(id);
  });

  test("a player's initiative roll from the sheet goes into the fight", async () => {
    await addNix();
    await addGoblins(1);
    const res = await t.call(ana.cookie, "POST", "/api/rolls", {
      requestId: "initiative-of-nix",
      characterId: nix,
      check: { kind: "initiative" },
    });
    const { total } = await json<{ total: number }>(res);
    expect(named((await view(gm))!, "Nix").initiative).toBe(total);
  });

  test("passing the turn twice by mistake passes it once", async () => {
    const started = await fight();
    const body = {
      type: "next",
      round: started.round,
      turnId: started.turnId,
    };
    const next = await done(body);
    expect(next.turnId).toBe(named(next, goblin.name.es).id);
    expect((await act(gm, body)).status).toBe(409);
  });

  test("damage to a character goes to its sheet, and can be undone", async () => {
    const started = await fight();
    const id = named(started, "Nix").id;
    const hurt = named(await done({ type: "damage", id, amount: 3 }), "Nix");
    expect(hurt.hitPoints.current).toBe(hurt.hitPoints.max - 3);
    const sheet = await json<{
      revision: number;
      canUndo: boolean;
      data: { state: { damage: number } };
    }>(await t.call(gm.cookie, "GET", `/api/characters/${nix}`));
    expect(sheet.data.state.damage).toBe(3);
    expect(sheet.canUndo).toBe(true);
    await done({ type: "condition", id, conditionId: "prone", on: true });
    expect(named((await view(gm))!, "Nix").conditions).toEqual(["prone"]);
  });

  test("a monster at 0 hit points loses its turn", async () => {
    const started = await fight();
    const enemy = named(started, goblin.name.es);
    const after = await done({ type: "damage", id: enemy.id, amount: 999 });
    expect(named(after, goblin.name.es).health).toBe("down");
    const next = await done({
      type: "next",
      round: after.round,
      turnId: after.turnId,
    });
    expect(next).toMatchObject({ round: 2, turnId: after.turnId });
    const healed = await done({ type: "heal", id: enemy.id, amount: 1 });
    expect(named(healed, goblin.name.es).hitPoints.current).toBe(1);
  });

  test("survives a restart, and ending it leaves nothing", async () => {
    const started = await fight();
    // Nothing is kept in memory: the stored document is the whole state.
    expect(await t.handle.combat.get(roomId)).toMatchObject({
      round: 1,
      turnId: started.turnId,
    });
    expect(await view(gm)).toEqual(started);
    await act(gm, { type: "end" });
    expect(await view(gm)).toBeNull();
    expect(await t.handle.combat.get(roomId)).toBeUndefined();
  });

  test("a character moved out of the room leaves the fight", async () => {
    await fight();
    const sheet = await json<{ revision: number }>(
      await t.call(ana.cookie, "GET", `/api/characters/${nix}`),
    );
    await t.call(ana.cookie, "PUT", `/api/characters/${nix}/room`, {
      revision: sheet.revision,
      roomId: null,
    });
    const after = (await view(gm))!;
    expect(after.combatants.map((c) => c.name)).toEqual([goblin.name.es]);
    expect(after.turnId).toBe(after.combatants[0]!.id);
  });
});

describe("rolling with a stat block", () => {
  const roll = (combatantId: string, extra: Record<string, unknown>) =>
    t.call(gm.cookie, "POST", `${url()}/roll`, {
      requestId: crypto.randomUUID(),
      combatantId,
      ...extra,
    });
  interface Roll {
    formula: string;
    hidden: boolean;
    characterName: string;
    total: number;
    natural?: number;
  }
  interface Attack {
    outcome: string;
    armorClass: number;
    attack: Roll;
    damage?: { roll: Roll; types: string[] };
  }
  const strike = (
    combatantId: string,
    targetId: string,
    requestId: string = crypto.randomUUID(),
    who: Person = gm,
    mode = "normal",
  ) =>
    t.call(who.cookie, "POST", `${url()}/attack`, {
      requestId,
      combatantId,
      targetId,
      section: "actions",
      index: attack,
      mode,
    });
  const attack = goblin.actions.findIndex((a) => a.attack !== undefined);

  test("attack, damage, critical hit and saving throw", async () => {
    const id = named(await fight(), goblin.name.es).id;
    const entry = goblin.actions[attack]!;
    const hit = await roll(id, {
      roll: { kind: "attack", section: "actions", index: attack },
    });
    expect(hit.status).toBe(201);
    expect(await json<Roll>(hit)).toMatchObject({
      formula: `1d20+${entry.attack}`,
      characterName: goblin.name.es,
      hidden: false,
    });
    const critical = await json<Roll>(
      await roll(id, {
        roll: {
          kind: "damage",
          section: "actions",
          index: attack,
          option: 0,
          critical: true,
        },
      }),
    );
    expect(critical.formula).toBe(
      entry.damage![0]!.formula.replace(
        /(\d+)d/g,
        (_, n) => `${Number(n) * 2}d`,
      ),
    );
    const save = await roll(id, { roll: { kind: "save", ability: "dex" } });
    expect(save.status).toBe(201);
    // The players read it in the history of the room.
    const seen = await json<Roll[]>(
      await t.call(ana.cookie, "GET", `/api/rooms/${roomId}/rolls`),
    );
    expect(seen).toHaveLength(3);
  });

  test("an attack against someone says if it hits and throws the damage", async () => {
    const combat = await fight();
    const id = named(combat, goblin.name.es).id;
    const target = combat.combatants.find((x) => x.kind === "character")!;
    const seen = new Set<string>();
    // Enough attacks to see hits and misses with a real die.
    for (let i = 0; i < 60; i++) {
      const res = await strike(id, target.id);
      expect(res.status).toBe(201);
      const made = await json<Attack>(res);
      seen.add(made.outcome);
      expect(made.armorClass).toBe(target.armorClass);
      const { natural, total } = made.attack;
      expect(made.outcome).toBe(
        natural === 20
          ? "critical"
          : natural === 1
            ? "fumble"
            : total >= target.armorClass
              ? "hit"
              : "miss",
      );
      const formula = goblin.actions[attack]!.damage![0]!.formula;
      expect(made.damage?.roll.formula).toBe(
        made.outcome === "hit"
          ? formula
          : made.outcome === "critical"
            ? criticalFormula(formula)
            : undefined,
      );
    }
    expect([...seen]).toContain("hit");
    expect([...seen]).toContain("miss");
    // Nothing is taken from the target until the game master says so.
    expect(
      (await view(gm))!.combatants.find((x) => x.id === target.id)!.hitPoints,
    ).toEqual(target.hitPoints);
  });

  test("an attack asked twice is the same one, and needs someone else", async () => {
    const combat = await fight();
    const id = named(combat, goblin.name.es).id;
    const target = combat.combatants.find((x) => x.kind === "character")!;
    const first = await json<Attack>(
      await strike(id, target.id, "same-attack"),
    );
    const again = await strike(id, target.id, "same-attack");
    expect(again.status).toBe(200);
    expect(await json<Attack>(again)).toEqual(first);
    expect((await strike(id, id)).status).toBe(404);
    expect((await strike(id, "nobody")).status).toBe(404);
    expect((await strike(id, target.id, undefined, ana)).status).toBe(403);
  });

  test("a goblin adds its extra damage only when it attacks with advantage", async () => {
    const combat = await fight();
    const id = named(combat, goblin.name.es).id;
    const target = combat.combatants.find((x) => x.kind === "character")!;
    const [base, extra] = goblin.actions[attack]!.damage!;
    expect(extra!.ifAdvantage).toBe(true);
    for (let i = 0; i < 60; i++) {
      const made = await json<Attack>(
        await strike(id, target.id, undefined, gm, "advantage"),
      );
      if (made.outcome !== "hit") continue;
      expect(made.damage!.roll.formula).toBe(
        `${base!.formula}+${extra!.formula}`,
      );
      return;
    }
    throw new Error("sixty attacks with advantage and no hit");
  });

  test("a hidden creature never rolls in the open", async () => {
    const id = (await addGoblins(1, true)).combatants[0]!.id;
    const made = await json<Roll>(
      await roll(id, { roll: { kind: "save", ability: "str" } }),
    );
    expect(made.hidden).toBe(true);
    expect(
      await json<Roll[]>(
        await t.call(ana.cookie, "GET", `/api/rooms/${roomId}/rolls`),
      ),
    ).toEqual([]);
  });

  test("every damage of the bestiary can be thrown, critical hits included", () => {
    for (const monster of loadBestiary()) {
      const entries = [
        ...monster.traits,
        ...monster.actions,
        ...monster.bonusActions,
        ...monster.reactions,
        ...(monster.legendary?.actions ?? []),
      ];
      for (const entry of entries) {
        for (const damage of entry.damage ?? []) {
          expect(parseFormula(damage.formula).ok).toBe(true);
          // Only an attack can be a critical hit.
          if (entry.attack === undefined) continue;
          const doubled = damage.formula.replace(
            /(\d+)d/g,
            (_, n) => `${Number(n) * 2}d`,
          );
          expect(parseFormula(doubled).ok).toBe(true);
        }
      }
    }
  });
});

describe("what does not leave the server", () => {
  test("a hidden enemy: not in the view, not announced, not in any number", async () => {
    await fight();
    const [forGm, forAna] = [await listen(gm), await listen(ana)];
    const before = await table(ana);
    const added = await addGoblins(1, true);
    const ghost = added.combatants.find((c) => c.hidden)!;
    await done({ type: "setInitiative", id: ghost.id, value: 10 });
    await done({ type: "damage", id: ghost.id, amount: 2 });
    await done({
      type: "condition",
      id: ghost.id,
      conditionId: "prone",
      on: true,
    });
    expect(await table(ana)).toEqual(before);
    expect(await forAna.changes()).toBe(0);
    expect(await forGm.changes()).toBe(4);
    expect(JSON.stringify(await table(ana))).not.toContain(ghost.id);

    // Its turn: the table keeps seeing the previous one, and is not told.
    const gmNow = (await view(gm))!;
    const during = await done({
      type: "next",
      round: gmNow.round,
      turnId: gmNow.turnId,
    });
    expect(during.turnId).toBe(ghost.id);
    expect(await table(ana)).toEqual(before);
    expect(await forAna.changes()).toBe(0);

    // Revealed, it appears, and only then is the table told.
    await done({ type: "update", id: ghost.id, hidden: false });
    expect((await table(ana))!.combatants).toHaveLength(3);
    expect(await forAna.changes()).toBe(1);
  });

  test("players get names and rough health, and only their own marked", async () => {
    await fight();
    const forAna = (await table(ana))!;
    const forBea = (await table(bea))!;
    expect(forAna.combatants.map((c) => Object.keys(c).sort())).toEqual([
      ["characterId", "health", "id", "kind", "mine", "name"],
      ["health", "id", "kind", "name"],
    ]);
    expect(forBea.combatants.some((c) => c.mine)).toBe(false);
  });
});
