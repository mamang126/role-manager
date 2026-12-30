import { describe, expect, test } from "bun:test";
import { characterSchema, type CharacterData } from "../character";
import { loadCatalog } from "../content";
import { REFERENCE_CASES, SKILL_ORDER } from "../reference-cases";
import { ABILITY_IDS } from "./context";
import { deriveSheet, type SheetAttack } from "./sheet";
import { validateCharacter } from "./validate";

const rules = loadCatalog();

const character = (choices: Record<string, unknown>): CharacterData =>
  characterSchema.parse({ name: "Prueba", choices });

const damageText = ({ damage }: SheetAttack) => {
  const bonus = damage.bonus.total;
  if (!damage.dice) return String(bonus);
  return bonus === 0
    ? damage.dice
    : `${damage.dice}${bonus > 0 ? "+" : ""}${bonus}`;
};

describe("reference characters (F3-3)", () => {
  test("there is one per class", () => {
    expect(REFERENCE_CASES.map((c) => c.classId).sort()).toEqual(
      Object.keys(rules.creation.classes).sort(),
    );
  });

  for (const { classId, choices, expect: want } of REFERENCE_CASES) {
    describe(classId, () => {
      const data = character(choices);
      const sheet = deriveSheet(data, rules);

      test("is valid", () => {
        expect(validateCharacter(data, rules)).toEqual([]);
      });

      test("abilities, saves and skills", () => {
        expect(ABILITY_IDS.map((a) => sheet.abilities[a].score.total)).toEqual(
          want.scores,
        );
        expect(ABILITY_IDS.map((a) => sheet.saves[a].value.total)).toEqual(
          want.saves,
        );
        expect(
          SKILL_ORDER.map(
            (id) => sheet.skills.find((s) => s.id === id)?.value.total,
          ),
        ).toEqual(want.skills);
      });

      test("armor class, hit points, initiative, speed and passive", () => {
        expect({
          armorClass: sheet.armorClass.total,
          hitPoints: sheet.hitPoints.total,
          initiative: sheet.initiative.total,
          speed: sheet.speed.total,
          passive: sheet.passivePerception.total,
        }).toEqual({
          armorClass: want.armorClass,
          hitPoints: want.hitPoints,
          initiative: want.initiative,
          speed: want.speed,
          passive: want.passive,
        });
      });

      test("attacks", () => {
        expect(
          Object.fromEntries(
            sheet.attacks.map((a) => [a.id, [a.toHit.total, damageText(a)]]),
          ),
        ).toEqual(want.attacks);
      });

      test("spells and limited resources", () => {
        const { spellcasting } = sheet;
        if (want.spells) {
          const casting = spellcasting.byAbility[spellcasting.ability!];
          const of = (kind: string) =>
            spellcasting.spells
              .filter((s) => s.kind === kind)
              .map((s) => s.id)
              .sort();
          expect(casting?.saveDc.total).toBe(want.spells.saveDc);
          expect(casting?.attack.total).toBe(want.spells.attack);
          expect(spellcasting.slots).toBe(want.spells.slots);
          expect(of("cantrip")).toEqual([...want.spells.cantrips].sort());
          expect(of("prepared")).toEqual([...want.spells.prepared].sort());
        } else {
          expect(spellcasting.spells).toEqual([]);
        }
        expect(
          Object.fromEntries(sheet.resources.map((r) => [r.id, r.max])),
        ).toEqual(want.uses);
      });

      test("every total is the sum of its parts", () => {
        const all = [
          sheet.armorClass,
          sheet.hitPoints,
          ...sheet.skills.map((s) => s.value),
          ...sheet.attacks.flatMap((a) => [a.toHit, a.damage.bonus]),
        ];
        for (const b of all) {
          expect(b.parts.reduce((n, p) => n + p.value, 0)).toBe(b.total);
          expect(b.parts.length).toBeGreaterThan(0);
        }
      });
    });
  }
});

describe("validation", () => {
  const valid = REFERENCE_CASES.find((c) => c.classId === "wizard")!;

  test("an empty draft asks for class, background, species and name", () => {
    const fields = validateCharacter(characterSchema.parse({}), rules).map(
      (i) => i.field,
    );
    for (const field of ["classId", "backgroundId", "speciesId", "name"]) {
      expect(fields).toContain(field);
    }
  });

  test("rejects what the class cannot take", () => {
    const data = character(valid.choices);
    data.choices.spells = ["cure-wounds", "sleep", "detect-magic", "sleep"];
    data.choices.classSkills = ["stealth", "arcana"];
    data.choices.abilities.base.str = 18;
    const issues = validateCharacter(data, rules).map(
      (i) => `${i.field}:${i.code}`,
    );
    expect(issues).toContain("spells:option");
    expect(issues).toContain("spells:duplicate");
    expect(issues).toContain("classSkills:option");
    expect(issues).toContain("classSkills:skill-repeated");
    expect(issues).toContain("abilities.base:scores");
  });

  test("point buy spends at most 27 points", () => {
    const data = character(valid.choices);
    data.choices.abilities.method = "pointBuy";
    data.choices.abilities.base = {
      str: 15,
      dex: 15,
      con: 15,
      int: 9,
      wis: 8,
      cha: 8,
    };
    expect(validateCharacter(data, rules)).toContainEqual(
      expect.objectContaining({ code: "points", actual: 28 }),
    );
  });

  test("warns about armor the character is not trained with", () => {
    const data = character(valid.choices);
    data.state = {
      ...characterSchema.parse({ state: {} }).state!,
      inventory: [{ key: "a", id: "chain-mail", quantity: 1, equipped: true }],
    };
    const sheet = deriveSheet(data, rules);
    expect(sheet.warnings).toContain("armor-untrained");
    expect(sheet.speed.total).toBe(6);
  });
});
