import { describe, expect, test } from "bun:test";
import type { GmCombatant, GmCombatView } from "@role-manager/protocol";
import { combatantOfToken, gmMarks, publicMarks } from "./marks";

const one = (id: string, extra: Partial<GmCombatant>): GmCombatant => ({
  id,
  kind: "monster",
  name: id,
  hidden: false,
  initiative: 10,
  initiativeBonus: 0,
  surprised: false,
  health: "healthy",
  hitPoints: { current: 7, max: 7, temp: 0 },
  armorClass: 12,
  conditions: [],
  canMoveUp: false,
  canMoveDown: false,
  ...extra,
});

const combat: GmCombatView = {
  audience: "gm",
  round: 1,
  turnId: "goblin",
  combatants: [
    one("goblin", {
      token: { sceneId: "s", tokenId: "t1", hidden: false },
    }),
    one("nix", { kind: "character", characterId: "c1", health: "down" }),
    one("unplaced", { health: "down" }),
  ],
};

const tokens = [{ id: "t1" }, { id: "t2", characterId: "c1" }, { id: "t3" }];

describe("combat on the map", () => {
  test("the turn and the fallen, by their tokens", () => {
    expect(gmMarks(combat, tokens)).toEqual({ turn: ["t1"], down: ["t2"] });
    expect(gmMarks(null, tokens)).toEqual({ turn: [], down: [] });
  });

  test("no turn while the combat is being prepared", () => {
    expect(gmMarks({ ...combat, round: 0 }, tokens).turn).toEqual([]);
  });

  test("whose token is it", () => {
    expect(combatantOfToken(combat, tokens[0]!)?.id).toBe("goblin");
    expect(combatantOfToken(combat, tokens[1]!)?.id).toBe("nix");
    expect(combatantOfToken(combat, tokens[2]!)).toBeUndefined();
  });

  test("the screen marks only what it is told", () => {
    expect(
      publicMarks({
        audience: "public",
        round: 2,
        turnId: "a",
        nextId: null,
        combatants: [
          {
            id: "a",
            kind: "monster",
            name: "A",
            health: "down",
            tokenIds: ["x"],
          },
          { id: "b", kind: "monster", name: "B", health: "healthy" },
        ],
      }),
    ).toEqual({ turn: ["x"], down: ["x"] });
  });
});
