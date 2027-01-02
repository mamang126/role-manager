import { describe, expect, test } from "bun:test";
import {
  characterSchema,
  stateSchema,
  type CharacterData,
  type CharacterState,
} from "../character";
import { loadCatalog } from "../content";
import { REFERENCE_CASES } from "../reference-cases";
import { characterEffects, SPELL_DICE, spellEffectId } from "./effects";
import { startingInventory } from "./inventory";
import { rollFor } from "./rolls";
import { deriveSheet } from "./sheet";
import { turnHelp, type TurnHelp, type TurnOption } from "./turn";

const rules = loadCatalog();

/** The reference character of the class, finished, with its starting equipment. */
function hero(
  classId: string,
  state: Partial<CharacterState> = {},
  choices: Record<string, unknown> = {},
): CharacterData {
  const found = REFERENCE_CASES.find((c) => c.classId === classId)!;
  const data = characterSchema.parse({
    choices: { ...found.choices, ...choices },
  });
  data.state = stateSchema.parse({
    ...startingInventory(data, rules),
    ...state,
  });
  return data;
}

const GROUPS = ["start", "action", "bonus", "reaction", "onHit"] as const;
const find = (help: TurnHelp, id: string): TurnOption | undefined =>
  GROUPS.flatMap((g) => help[g]).find((o) => o.id === id);
const ids = (list: TurnOption[], kind?: TurnOption["kind"]) =>
  list.filter((o) => !kind || o.kind === kind).map((o) => o.id);
const formulas = (option: TurnOption | undefined) =>
  option?.rolls.map((r) => r.formula);
const features = (help: TurnHelp) =>
  Object.fromEntries(
    (["action", "bonus", "reaction", "onHit"] as const).map((g) => [
      g,
      ids(help[g], "feature"),
    ]),
  );
const NONE = { action: [], bonus: [], reaction: [], onHit: [] };

/*
 * One case per class, checked by hand against the manual: which features the turn offers and
 * where, and what the typical roll of the class is. The numbers of the sheet itself are the
 * reference ones of `engine.test.ts`.
 */
describe("the turn of each class (F5-5)", () => {
  test("barbarian: rage is a bonus action and the goliath adds fire on a hit", () => {
    const help = turnHelp(hero("barbarian"), rules);
    // class/barbarian «Furia», species/goliath «Abrasión del fuego», background/soldier.
    expect(features(help)).toEqual({
      ...NONE,
      bonus: ["feature:rage"],
      onHit: ["feature:fires-burn", "feature:savage-attacker"],
    });
    expect(find(help, "feature:rage")!.cost?.resource).toEqual({
      id: "rage",
      max: 2,
      left: 2,
    });
    expect(formulas(find(help, "weapon:greataxe"))).toEqual([
      "1d20+5",
      "1d12+3",
    ]);
    expect(formulas(find(help, "feature:fires-burn"))).toEqual(["1d10"]);
    // rule/ligera: four hand axes, the extra attack without the modifier.
    expect(formulas(find(help, "offhand:handaxe"))).toEqual(["1d20+5", "1d6"]);
    expect(help.speed).toBe(10.5);
  });

  test("bard: inspiration and healing word are bonus actions", () => {
    const help = turnHelp(hero("bard"), rules);
    expect(features(help)).toEqual({
      ...NONE,
      bonus: ["feature:bardic-inspiration"],
    });
    // spell/healing-word: 2d4 plus Charisma (+3).
    const word = help.bonus.find((o) => o.id === "spell:healing-word")!;
    expect(formulas(word)).toEqual(["2d4+3"]);
    expect(word.cost?.slot).toEqual({ max: 2, left: 2 });
    // spell/vicious-mockery: Wisdom save, DC 13.
    expect(find(help, "spell:vicious-mockery")!.save).toEqual({
      abilities: ["wis"],
      dc: 13,
    });
  });

  test("cleric: guiding bolt attacks and the dwarf feels the stone", () => {
    const help = turnHelp(hero("cleric"), rules);
    expect(features(help)).toEqual({
      ...NONE,
      bonus: ["feature:stonecunning"],
    });
    expect(ids(help.bonus, "spell")).toEqual([
      "spell:shield-of-faith",
      "spell:healing-word",
    ]);
    expect(formulas(find(help, "spell:guiding-bolt"))).toEqual([
      "1d20+5",
      "4d6",
    ]);
    // spell/sacred-flame: Dexterity save, no attack roll.
    expect(find(help, "spell:sacred-flame")).toMatchObject({
      save: { abilities: ["dex"], dc: 13 },
      rolls: [{ formula: "1d8", purpose: "damage" }],
    });
  });

  test("druid: produce flame is cast with a bonus action and thrown with an action", () => {
    const help = turnHelp(hero("druid"), rules);
    expect(features(help)).toEqual(NONE);
    expect(formulas(find(help, "spell:produce-flame"))).toEqual([]);
    expect(formulas(find(help, "spell:produce-flame:throw"))).toEqual([
      "1d20+5",
      "1d8",
    ]);
    expect(ids(help.bonus, "spell")).toEqual(["spell:produce-flame"]);
    // spell/shield is a reaction; spell/mending takes a minute.
    expect(ids(help.reaction, "spell")).toEqual(["spell:shield"]);
    expect(find(help, "spell:mending")!.unavailable).toBe("takes-too-long");
    // species/elf «Elfo de los bosques».
    expect(help.speed).toBe(10.5);
  });

  test("fighter: second wind heals 1d10+1 and the orc can dash as a bonus action", () => {
    const help = turnHelp(hero("fighter"), rules);
    expect(features(help)).toEqual({
      ...NONE,
      bonus: ["feature:second-wind", "feature:adrenaline-rush"],
      onHit: ["feature:savage-attacker"],
    });
    expect(formulas(find(help, "feature:second-wind"))).toEqual(["1d10+1"]);
    expect(formulas(find(help, "weapon:greatsword"))).toEqual([
      "1d20+5",
      "2d6+3",
    ]);
    // equipment/healers-kit comes with the background.
    expect(find(help, "item:healers-kit")).toBeDefined();
  });

  test("monk: one more unarmed strike as a bonus action, without armor", () => {
    const help = turnHelp(hero("monk"), rules);
    expect(features(help)).toEqual({
      ...NONE,
      bonus: ["feature:martial-arts"],
    });
    expect(formulas(find(help, "feature:martial-arts"))).toEqual([
      "1d20+5",
      "1d6+3",
    ]);
    // class/monk: Dexterity may replace Strength in the DC of a grapple.
    expect(find(help, "basic:grapple")!.save!.dc).toBe(13);

    const dressed = hero("monk");
    dressed.state!.inventory.push({
      key: "item-99",
      id: "shield",
      quantity: 1,
      equipped: true,
    });
    expect(
      find(turnHelp(dressed, rules), "feature:martial-arts")!.unavailable,
    ).toBe("armored");
  });

  test("paladin: breath weapon replaces an attack, lay on hands is a bonus action", () => {
    const help = turnHelp(hero("paladin"), rules);
    expect(features(help)).toEqual({
      ...NONE,
      action: ["feature:breath-weapon"],
      bonus: ["feature:lay-on-hands"],
      onHit: ["feature:savage-attacker"],
    });
    // species/dragonborn: Dexterity, DC 8 + CON 2 + proficiency 2.
    expect(find(help, "feature:breath-weapon")).toMatchObject({
      save: { abilities: ["dex"], dc: 12 },
      rolls: [{ formula: "1d10" }],
      notes: ["replaces-attack"],
    });
    expect(find(help, "spell:searing-smite")!.trigger).toContain("acertar");
    // equipment/longsword is versatile.
    expect(formulas(find(help, "weapon:longsword"))).toEqual([
      "1d20+5",
      "1d8+3",
      "1d10+3",
    ]);
  });

  test("ranger: the mark has its own uses and adds its die on later hits", () => {
    const help = turnHelp(hero("ranger"), rules);
    expect(features(help)).toEqual(NONE);
    expect(find(help, "spell:hunters-mark")!.cost).toEqual({
      resource: { id: "favored-enemy", max: 2, left: 2 },
      slot: { max: 2, left: 2 },
    });
    expect(formulas(find(help, "spell:hunters-mark:hit"))).toEqual(["1d6"]);
  });

  test("rogue: sneak attack adds 1d6 and the dagger strikes twice within the action", () => {
    const help = turnHelp(hero("rogue"), rules);
    expect(features(help)).toEqual({
      ...NONE,
      onHit: ["feature:sneak-attack"],
    });
    expect(formulas(find(help, "feature:sneak-attack"))).toEqual(["1d6"]);
    // rule/mellar: with the dagger's mastery the extra attack is part of the action.
    expect(ids(help.action)).toContain("offhand:dagger");
    expect(ids(help.bonus)).toContain("offhand:shortsword");
  });

  test("sorcerer: innate sorcery is a bonus action", () => {
    const help = turnHelp(hero("sorcerer"), rules);
    expect(features(help)).toEqual({
      ...NONE,
      bonus: ["feature:innate-sorcery"],
    });
    expect(formulas(find(help, "spell:fire-bolt"))).toEqual(["1d20+5", "1d10"]);
    expect(find(help, "spell:burning-hands")!.save!.dc).toBe(13);
  });

  test("warlock: hex is a bonus action and armor of shadows costs nothing", () => {
    const help = turnHelp(hero("warlock"), rules);
    expect(ids(help.bonus, "spell")).toEqual(["spell:hex"]);
    expect(find(help, "spell:mage-armor")!.cost).toBeUndefined();
    expect(formulas(find(help, "spell:hex:hit"))).toEqual(["1d6"]);
    expect(find(help, "spell:hex")!.cost?.slot).toEqual({ max: 1, left: 1 });
  });

  test("warlock: the pact blade and the chain have their own action", () => {
    const blade = turnHelp(
      hero("warlock", {}, { invocation: "pacto-del-filo" }),
      rules,
    );
    expect(ids(blade.bonus, "feature")).toEqual(["feature:pacto-del-filo"]);
    const chain = turnHelp(
      hero("warlock", {}, { invocation: "pacto-de-la-cadena" }),
      rules,
    );
    // rule/pacto-de-la-cadena: summoned with the magic action, not in an hour.
    expect(find(chain, "spell:find-familiar")!.unavailable).toBeUndefined();
    expect(ids(chain.action, "feature")).toEqual([
      "feature:pacto-de-la-cadena",
    ]);
  });

  test("wizard: only prepared spells, and shield as a reaction", () => {
    const help = turnHelp(hero("wizard"), rules);
    expect(ids(help.reaction, "spell")).toEqual(["spell:shield"]);
    // Written in the book but not prepared: rituals only, not in a turn.
    expect(find(help, "spell:feather-fall")).toBeUndefined();
    expect(find(help, "spell:thunderwave")).toBeUndefined();
    expect(formulas(find(help, "spell:magic-missile"))).toEqual(["1d4+1"]);
    expect(ids(help.bonus, "feature")).toEqual(["feature:rock-gnome"]);
  });

  test("everybody can take the actions of the manual and an opportunity attack", () => {
    for (const { classId } of REFERENCE_CASES) {
      const help = turnHelp(hero(classId), rules);
      expect(ids(help.action, "basic")).toEqual(
        [
          "grapple",
          "shove",
          "dash",
          "disengage",
          "dodge",
          "help",
          "hide",
          "search",
          "study",
          "influence",
          "ready",
          "utilize",
        ].map((key) => `basic:${key}`),
      );
      expect(ids(help.reaction, "basic")).toEqual(["basic:opportunity-attack"]);
      expect(ids(help.movement)).toEqual(["basic:move"]);
      // Every option points at the manual, and every roll can be made by the server.
      const data = hero(classId);
      for (const option of [
        ...GROUPS.flatMap((g) => help[g]),
        ...help.movement,
      ]) {
        const [type = "", id = ""] = (option.ref ?? "").split("/");
        expect(rules.get(type, id)).toBeDefined();
        for (const roll of option.rolls) {
          expect(rollFor(data, rules, roll.check)?.formula).toBe(roll.formula);
        }
      }
    }
  });
});

describe("at 0 hit points", () => {
  const down = () => hero("fighter", { damage: 12 });

  test("only the death save, and the orc may stand back up", () => {
    const help = turnHelp(down(), rules);
    expect(help.status).toBe("down");
    expect(ids(help.start)).toEqual([
      "basic:death-save",
      "feature:relentless-endurance",
    ]);
    expect(formulas(help.start[0])).toEqual(["1d20"]);
    expect(help.start.every((o) => !o.unavailable)).toBe(true);
    for (const option of [...help.action, ...help.bonus, ...help.reaction]) {
      expect(option.unavailable).toBe("unconscious");
    }
    expect(help.speed).toBe(0);
    expect(help.movement[0]!.unavailable).toBe("unconscious");
  });

  test("once spent, relentless endurance says so", () => {
    const help = turnHelp(
      hero("fighter", { damage: 12, used: { "relentless-endurance": 1 } }),
      rules,
    );
    expect(find(help, "feature:relentless-endurance")!.unavailable).toBe(
      "no-uses",
    );
  });

  test("stable rolls nothing, and three failures are death", () => {
    const stable = turnHelp(
      hero("fighter", {
        damage: 12,
        deathSaves: { successes: 3, failures: 0 },
      }),
      rules,
    );
    expect(stable.status).toBe("stable");
    expect(find(stable, "basic:death-save")).toBeUndefined();

    const dead = turnHelp(
      hero("fighter", {
        damage: 12,
        deathSaves: { successes: 0, failures: 3 },
      }),
      rules,
    );
    expect(dead.status).toBe("dead");
    expect(dead.start).toEqual([]);
    expect(find(dead, "weapon:flail")!.unavailable).toBe("dead");
  });
});

describe("without slots or uses", () => {
  test("level 1 spells need a slot; cantrips do not", () => {
    const help = turnHelp(hero("cleric", { slotsUsed: 2 }), rules);
    expect(find(help, "spell:bless")!.unavailable).toBe("no-slots");
    expect(find(help, "spell:guidance")!.unavailable).toBeUndefined();
    // Magic Initiate gives one casting of healing word without a slot.
    expect(find(help, "spell:healing-word")!.unavailable).toBeUndefined();
    const spent = turnHelp(
      hero("cleric", {
        slotsUsed: 2,
        used: { "magic-initiate-healing-word": 1 },
      }),
      rules,
    );
    expect(find(spent, "spell:healing-word")!.unavailable).toBe("no-slots");
  });

  test("a feature without uses left", () => {
    const help = turnHelp(
      hero("fighter", { used: { "second-wind": 2 } }),
      rules,
    );
    expect(find(help, "feature:second-wind")!.unavailable).toBe("no-uses");
  });

  test("armor without training stops every spell", () => {
    const data = hero("wizard");
    data.state!.inventory.push({
      key: "item-99",
      id: "chain-mail",
      quantity: 1,
      equipped: true,
    });
    const help = turnHelp(data, rules);
    expect(help.warnings).toContainEqual({ key: "armor-untrained" });
    expect(find(help, "spell:ray-of-frost")!.unavailable).toBe(
      "armor-untrained",
    );
  });
});

describe("conditions that limit", () => {
  test("incapacitated: no actions, but it can still move", () => {
    const help = turnHelp(hero("fighter", { conditions: ["stunned"] }), rules);
    expect(help.status).toBe("incapacitated");
    expect(find(help, "weapon:flail")!.unavailable).toBe("incapacitated");
    expect(find(help, "feature:second-wind")!.unavailable).toBe(
      "incapacitated",
    );
    // condition/stunned does not touch the speed.
    expect(help.speed).toBe(9);
    expect(help.movement[0]!.unavailable).toBeUndefined();
  });

  test("grappled: speed 0, dodging is lost and attacks have disadvantage", () => {
    const help = turnHelp(hero("fighter", { conditions: ["grappled"] }), rules);
    expect(help.speed).toBe(0);
    expect(help.movement[0]!.unavailable).toBe("speed-zero");
    expect(find(help, "basic:dodge")!.unavailable).toBe("speed-zero");
    expect(find(help, "weapon:flail")!.unavailable).toBeUndefined();
    expect(help.warnings).toEqual([
      { key: "attack-disadvantage", conditions: ["grappled"] },
    ]);
  });

  test("prone: stand up for half the speed, or crawl", () => {
    const help = turnHelp(hero("fighter", { conditions: ["prone"] }), rules);
    expect(help.movement.map((o) => [o.id, o.distance])).toEqual([
      ["basic:stand-up", 4.5],
      ["basic:crawl", 4.5],
    ]);
  });

  test("exhaustion takes speed and warns of the penalty", () => {
    const help = turnHelp(hero("fighter", { exhaustion: 2 }), rules);
    expect(help.speed).toBe(6);
    expect(help.warnings).toEqual([{ key: "exhaustion", value: 4 }]);
    expect(turnHelp(hero("fighter", { exhaustion: 6 }), rules).status).toBe(
      "dead",
    );
  });
});

describe("effect dice", () => {
  test("every die listed for a spell is written in its text", () => {
    for (const [id, rolls] of Object.entries(SPELL_DICE)) {
      const spell = rules.get("spell", id);
      expect(spell?.type).toBe("spell");
      const text = spell?.type === "spell" ? spell.text.es : "";
      for (const roll of rolls) {
        const written = roll.flat ? `${roll.dice} + ${roll.flat}` : roll.dice;
        expect({ id, found: text.includes(written) }).toEqual({
          id,
          found: true,
        });
        expect({
          id,
          modifier: text.includes(`${roll.dice} más tu modificador`),
        }).toEqual({ id, modifier: roll.modifier === true });
      }
    }
  });

  test("a spell of levels 0 and 1 that deals or heals dice is listed", () => {
    // The dice of these change somebody else's roll; nobody rolls them to cast.
    const others = ["bane", "bless", "guidance", "resistance"];
    const missing = rules.entries.flatMap((e) =>
      e.type === "spell" &&
      e.level <= 1 &&
      /\d+d\d+/.test(e.text.es) &&
      !SPELL_DICE[e.id] &&
      !others.includes(e.id)
        ? [e.id]
        : [],
    );
    expect(missing).toEqual([]);
  });

  test("the dice of features and objects are written in the manual too", () => {
    const written = (type: string, id: string) =>
      JSON.stringify(rules.get(type, id));
    expect(written("class", "fighter")).toContain("1d10 más tu nivel");
    expect(written("class", "rogue")).toContain("1d6 de daño adicional");
    expect(written("species", "dragonborn")).toContain("1d10 de daño");
    for (const dice of ["1d10", "1d6", "1d12", "1d8"]) {
      expect(written("species", "goliath")).toContain(dice);
    }
    expect(written("equipment", "potion-of-healing")).toContain("2d4 + 2");
  });

  test("a critical hit doubles damage, never healing", () => {
    const data = hero("ranger");
    const roll = (id: string) =>
      rollFor(data, rules, { kind: "effect", id, critical: true })?.formula;
    expect(roll(spellEffectId("hunters-mark", 0))).toBe("2d6");
    expect(roll(spellEffectId("cure-wounds", 0))).toBe("2d8+2");
  });

  test("nobody rolls an effect they do not have", () => {
    const data = hero("fighter");
    expect(
      rollFor(data, rules, { kind: "effect", id: "spell:fire-bolt" }),
    ).toBeUndefined();
    expect(
      [
        ...characterEffects(data, rules, deriveSheet(data, rules)).keys(),
      ].sort(),
    ).toEqual(["feature:second-wind", "item:potion-of-healing"]);
  });
});
