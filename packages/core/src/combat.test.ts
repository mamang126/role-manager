import { describe, expect, test } from "bun:test";
import type { Combat, Combatant } from "@role-manager/protocol";
import {
  adoptTokens,
  addCombatants,
  emptyCombat,
  followTokens,
  freeTag,
  gmCombatView,
  gmName,
  moveCombatant,
  passTurn,
  pruneCombat,
  publicCombatView,
  removeCombatant,
  setInitiative,
  startCombat,
  updateCombatant,
  type CombatCharacters,
} from "./combat";

const characters: CombatCharacters = new Map([
  [
    "sheet-nix",
    {
      name: "Nix",
      ownerId: "ana",
      hitPoints: { current: 9, max: 9, temp: 0 },
      armorClass: 14,
      initiativeBonus: 3,
      conditions: [],
    },
  ],
]);

const hero = (initiative: number | null): Combatant => ({
  id: "nix",
  kind: "character",
  characterId: "sheet-nix",
  number: null,
  hidden: false,
  initiative,
  initiativeBonus: 3,
  surprised: false,
  conditions: [],
});

const monster = (
  id: string,
  initiative: number | null,
  extra: Partial<Combatant> = {},
): Combatant => ({
  id,
  kind: "monster",
  monsterId: "goblin",
  name: "Goblin",
  number: null,
  hidden: false,
  initiative,
  initiativeBonus: 2,
  surprised: false,
  hitPoints: { max: 7, damage: 0, temp: 0 },
  conditions: [],
  ...extra,
});

const combat = (...list: Combatant[]) => addCombatants(emptyCombat(), list);
const started = (...list: Combatant[]) => startCombat(combat(...list))!;
const order = (c: Combat) => c.combatants.map((x) => x.id);
const turn = (c: Combat) => [c.round, c.turnId];
const seen = (c: Combat) => publicCombatView(c, characters, "ana")!;
const names = (c: Combat) => seen(c).combatants.map((x) => x.name);
const armor = () => 15;

describe("order", () => {
  test("highest initiative first, ties as they came, without one at the end", () => {
    const c = combat(
      monster("a", 5),
      hero(null),
      monster("b", 18),
      monster("c", 5),
    );
    expect(order(c)).toEqual(["b", "a", "c", "nix"]);
    expect(order(setInitiative(c, "nix", 5))).toEqual(["b", "a", "c", "nix"]);
    expect(order(setInitiative(c, "nix", 20))).toEqual(["nix", "b", "a", "c"]);
  });

  test("only a tie can be broken by hand", () => {
    const c = combat(monster("a", 12), monster("b", 12), hero(3));
    expect(order(moveCombatant(c, "b", -1))).toEqual(["b", "a", "nix"]);
    expect(order(moveCombatant(c, "nix", -1))).toEqual(["a", "b", "nix"]);
    const view = gmCombatView(c, characters, armor);
    expect(view.combatants.map((x) => [x.canMoveUp, x.canMoveDown])).toEqual([
      [false, true],
      [true, false],
      [false, false],
    ]);
  });
});

describe("turns", () => {
  test("do not start while someone has no initiative", () => {
    expect(startCombat(combat(monster("a", 5), hero(null)))).toBeUndefined();
    expect(startCombat(emptyCombat())).toBeUndefined();
    expect(turn(started(monster("a", 5), hero(9)))).toEqual([1, "nix"]);
  });

  test("go round, count it and can be taken back", () => {
    let c = started(hero(15), monster("a", 5));
    c = passTurn(c, 1);
    expect(turn(c)).toEqual([1, "a"]);
    c = passTurn(c, 1);
    expect(turn(c)).toEqual([2, "nix"]);
    c = passTurn(c, -1);
    expect(turn(c)).toEqual([1, "a"]);
    const first = passTurn(c, -1);
    expect(turn(passTurn(first, -1))).toEqual([1, "nix"]);
  });

  test("skip a dead monster but not a fallen character", () => {
    let c = started(hero(15), monster("a", 10), monster("b", 5));
    c = updateCombatant(c, "a", { hitPoints: { max: 7, damage: 7, temp: 0 } });
    expect(turn(passTurn(c, 1))).toEqual([1, "b"]);
    const fallen: CombatCharacters = new Map([
      [
        "sheet-nix",
        {
          ...characters.get("sheet-nix")!,
          hitPoints: { current: 0, max: 9, temp: 0 },
        },
      ],
    ]);
    expect(publicCombatView(c, fallen)!.combatants[0]!.health).toBe("down");
    expect(turn(passTurn(passTurn(c, 1), 1))).toEqual([2, "nix"]);
  });

  test("removing whoever has the turn passes it on, round included", () => {
    let c = started(hero(15), monster("a", 10), monster("b", 5));
    c = passTurn(c, 1);
    expect(turn(removeCombatant(c, "a"))).toEqual([1, "b"]);
    c = passTurn(c, 1);
    expect(turn(removeCombatant(c, "b"))).toEqual([2, "nix"]);
    expect(turn(removeCombatant(started(hero(1)), "nix"))).toEqual([1, null]);
  });

  test("a newcomer without initiative gets no turn yet", () => {
    let c = started(hero(15), monster("a", 10));
    c = addCombatants(c, [monster("late", null)]);
    expect(turn(passTurn(passTurn(c, 1), 1))).toEqual([2, "nix"]);
  });

  test("a character that left the room leaves the combat", () => {
    const c = started(hero(15), monster("a", 10));
    const pruned = pruneCombat(c, new Map());
    expect(order(pruned)).toEqual(["a"]);
    expect(turn(pruned)).toEqual([1, "a"]);
  });
});

describe("what the table sees", () => {
  test("a hidden creature in the middle of the order leaves no trace", () => {
    const c = started(
      hero(15),
      monster("ghost", 10, { hidden: true }),
      monster("a", 5),
    );
    const without = started(hero(15), monster("a", 5));
    const view = seen(c);
    expect(view.combatants.map((x) => x.id)).toEqual(["nix", "a"]);
    expect(view).toEqual(seen(without));
    // Its turn: the table still sees the previous one.
    const during = passTurn(c, 1);
    expect(during.turnId).toBe("ghost");
    expect(seen(during)).toEqual(view);
    expect(seen(passTurn(during, 1)).turnId).toBe("a");
    expect(JSON.stringify(seen(during))).not.toContain("ghost");
  });

  test("a hidden creature first in the order keeps the previous round", () => {
    const c = started(
      monster("ghost", 20, { hidden: true }),
      hero(15),
      monster("a", 5),
    );
    // Round 1 has begun for the game master only.
    expect(seen(c)).toMatchObject({ round: 0, turnId: null, nextId: "nix" });
    const round2 = passTurn(passTurn(passTurn(c, 1), 1), 1);
    expect(turn(round2)).toEqual([2, "ghost"]);
    expect(seen(round2)).toMatchObject({
      round: 1,
      turnId: "a",
      nextId: "nix",
    });
  });

  test("nothing at all while every creature is hidden", () => {
    const c = combat(monster("ghost", 10, { hidden: true }));
    expect(publicCombatView(c, characters)).toBeUndefined();
  });

  test("numbers are given on sight, so they show no gap", () => {
    let c = combat(
      monster("a", 10),
      monster("ghost", 8, { hidden: true }),
      monster("b", 5),
    );
    expect(names(c)).toEqual(["Goblin 1", "Goblin 2"]);
    c = updateCombatant(c, "ghost", { hidden: false });
    expect(names(c)).toEqual(["Goblin 1", "Goblin 3", "Goblin 2"]);
  });

  test("a single creature has no number, and the hidden are lettered for the master", () => {
    const c = combat(
      monster("a", 10),
      monster("x", 8, { hidden: true }),
      monster("y", 7, { hidden: true }),
    );
    expect(names(c)).toEqual(["Goblin"]);
    expect(
      gmCombatView(c, characters, armor).combatants.map((x) => x.name),
    ).toEqual(["Goblin", "Goblin (A)", "Goblin (B)"]);
  });

  test("only names and rough health, and which one is yours", () => {
    const c = updateCombatant(started(hero(15), monster("a", 5)), "a", {
      hitPoints: { max: 7, damage: 2, temp: 1 },
      conditions: ["prone"],
    });
    expect(seen(c).combatants).toEqual([
      {
        id: "nix",
        kind: "character",
        name: "Nix",
        health: "healthy",
        mine: true,
        characterId: "sheet-nix",
      },
      { id: "a", kind: "monster", name: "Goblin", health: "hurt" },
    ]);
    expect(
      publicCombatView(c, characters, "bea")!.combatants[0],
    ).not.toHaveProperty("mine");
  });

  test("its player learns that the initiative is missing", () => {
    const mine = (c: Combat, viewer: string) =>
      publicCombatView(c, characters, viewer)!.combatants[0]!;
    expect(mine(combat(hero(null)), "ana").needsInitiative).toBe(true);
    expect(mine(combat(hero(null)), "bea")).not.toHaveProperty(
      "needsInitiative",
    );
    expect(mine(combat(hero(4)), "ana")).not.toHaveProperty("needsInitiative");
  });

  test("a character is never hidden", () => {
    const c = updateCombatant(combat(hero(1)), "nix", { hidden: true });
    expect(names(c)).toEqual(["Nix"]);
  });
});

describe("tokens on the map", () => {
  const goblin = (id: string, hidden: boolean): Combatant => ({
    id,
    kind: "monster",
    monsterId: "guerrero-goblin",
    name: "Guerrero goblin",
    number: null,
    hidden,
    initiative: 10,
    initiativeBonus: 2,
    surprised: false,
    hitPoints: { max: 10, damage: 0, temp: 0 },
    conditions: [],
    sceneId: "s1",
    tokenId: `token-${id}`,
    tag: id === "a" ? 1 : 2,
  });
  const two = () =>
    addCombatants(emptyCombat(), [goblin("a", true), goblin("b", true)]);
  const names = (combat: Combat) =>
    publicCombatView(combat, characters)?.combatants.map((c) => c.name) ?? [];

  test("the table sees a monster when it sees its token, and numbers it then", () => {
    const combat = two();
    expect(names(combat)).toEqual([]);
    expect(gmName(combat, combat.combatants[1]!, characters)).toBe(
      "Guerrero goblin (B)",
    );
    // B comes into view first: it is the first goblin the table knows of.
    const seen = followTokens(combat, (c) => c.id === "b");
    expect(names(seen)).toEqual(["Guerrero goblin"]);
    const both = followTokens(seen, () => true);
    expect(names(both)).toEqual(["Guerrero goblin 2", "Guerrero goblin 1"]);
    // Out of sight again, it leaves the order and keeps its number.
    const dark = followTokens(both, (c) => c.id === "a");
    expect(names(dark)).toEqual(["Guerrero goblin 2"]);
  });

  test("a token that is gone leaves the monster as the table had it", () => {
    const seen = followTokens(two(), (c) => c.id === "a");
    const gone = followTokens(seen, () => undefined);
    expect(gone.combatants.map((c) => [c.tokenId, c.hidden])).toEqual([
      [undefined, false],
      [undefined, true],
    ]);
    // With nothing new to say it is the very same combat.
    expect(followTokens(gone, () => true)).toBe(gone);
  });

  test("the public view names only the tokens it is told about", () => {
    const combat = followTokens(two(), () => true);
    const view = publicCombatView(combat, characters, undefined, (c) =>
      c.id === "a" ? [c.tokenId!] : [],
    )!;
    expect(view.combatants.map((c) => c.tokenIds)).toEqual([
      ["token-a"],
      undefined,
    ]);
  });

  test("a piece put back takes its creature again, and only its own", () => {
    const seen = followTokens(two(), () => true);
    const gone = followTokens(seen, (c) =>
      c.tokenId === "token-a" ? undefined : true,
    );
    const piece = (
      id: string,
      name: string,
      monsterId = "guerrero-goblin",
    ) => ({
      id,
      name,
      monsterId,
    });
    const back = adoptTokens(gone, () => [
      piece("other-name", "Guerrero goblin"),
      piece("other-creature", "Guerrero goblin 1", "ogro"),
      piece("token-b", "Guerrero goblin 1"),
      piece("new", "Guerrero goblin 1"),
    ]);
    expect(back.combatants.map((c) => c.tokenId)).toEqual(["new", "token-b"]);
    expect(adoptTokens(gone, () => [])).toBe(gone);
  });

  test("the lowest free letter", () => {
    expect(freeTag(two().combatants, "Guerrero goblin")).toBe(3);
    expect(freeTag(two().combatants.slice(1), "Guerrero goblin")).toBe(1);
  });
});
