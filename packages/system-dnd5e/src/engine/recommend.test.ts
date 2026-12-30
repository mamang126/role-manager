import { describe, expect, test } from "bun:test";
import { changeRoot, setChoice } from "../changes";
import { emptyCharacter, type Choices } from "../character";
import { loadCatalog } from "../content";
import { applyRecommendations } from "./recommend";
import { deriveSheet } from "./sheet";
import { validateCharacter } from "./validate";
import { assistantView } from "./view";

const rules = loadCatalog();
const classes = Object.keys(rules.creation.classes);
const species = Object.keys(rules.creation.species);
const backgrounds = Object.keys(rules.creation.backgrounds);

const draft = (choices: Partial<Choices>) => {
  const data = emptyCharacter();
  Object.assign(data.choices, choices);
  return data;
};
const quick = (choices: Partial<Choices>) =>
  applyRecommendations(draft(choices), rules, "Ayla");

describe("quick path", () => {
  test("from nothing gives a valid character", () => {
    const data = quick({});
    expect(validateCharacter(data, rules)).toEqual([]);
    expect(data.choices.classId).toBe("fighter");
  });

  // Every class with every species and every background.
  test.each(classes)("%s is valid with any species and background", (id) => {
    for (const speciesId of species) {
      for (const backgroundId of backgrounds) {
        const data = quick({ classId: id, speciesId, backgroundId });
        expect(
          validateCharacter(data, rules),
          `${speciesId} ${backgroundId}`,
        ).toEqual([]);
        expect(deriveSheet(data, rules).hitPoints.total).toBeGreaterThan(6);
      }
    }
  });

  test("leaves no undefined value, which could not be stored", () => {
    for (const classId of classes) {
      const data = quick({ classId });
      expect(JSON.parse(JSON.stringify(data))).toStrictEqual(data);
    }
  });

  test("keeps what the player had chosen", () => {
    const data = quick({ classId: "wizard", languages: ["orco", "goblin"] });
    expect(data.choices.languages).toEqual(["orco", "goblin"]);
  });

  test("completes every pact and every order", () => {
    const cases: Partial<Choices>[] = [
      { classId: "warlock", invocation: "pacto-del-filo" },
      { classId: "warlock", invocation: "pacto-de-la-cadena" },
      { classId: "warlock", invocation: "pacto-del-grimorio" },
      { classId: "warlock", invocation: "mente-sobrenatural" },
      { classId: "cleric", order: "thaumaturge" },
      { classId: "druid", order: "naturalist" },
      { classId: "fighter", speciesId: "human" },
    ];
    for (const choices of cases) {
      expect(validateCharacter(quick(choices), rules)).toEqual([]);
    }
  });
});

describe("assistant view", () => {
  const visible = (classId: string) =>
    assistantView(draft({ classId }), rules)
      .steps.filter((s) => s.visible)
      .map((s) => s.id);

  test("hides the spells step for classes without spells", () => {
    expect(visible("fighter")).not.toContain("spells");
    expect(visible("wizard")).toContain("spells");
  });

  test("marks as many options as must be chosen", () => {
    for (const classId of classes) {
      for (const speciesId of species) {
        const data = quick({ classId, speciesId });
        for (const field of assistantView(data, rules).fields) {
          const marked = field.options.filter((o) => o.recommended).length;
          expect(marked, `${classId} ${speciesId} ${field.id}`).toBe(
            field.count,
          );
        }
      }
    }
  });

  test("names or lets the interface name every option", () => {
    const data = quick({ classId: "bard", speciesId: "human" });
    const view = assistantView(data, rules);
    const skills = view.fields.find((f) => f.id === "classSkills")?.options;
    expect(skills?.every((o) => o.name === "" && o.description)).toBe(true);
  });
});

describe("changing an earlier choice", () => {
  test("says what is lost and drops it", () => {
    const data = quick({});
    const { choices, lost } = changeRoot(data.choices, "classId", "wizard");
    expect(lost).toContain("fightingStyle");
    expect(lost).toContain("weaponMastery");
    expect(choices.fightingStyle).toBeUndefined();
    expect(choices.weaponMastery).toEqual([]);
    expect(choices.speciesId).toBe(data.choices.speciesId);
  });

  test("loses nothing when nothing had been chosen", () => {
    const { lost } = changeRoot(emptyCharacter().choices, "classId", "bard");
    expect(lost).toEqual([]);
  });
});

describe("setting one choice", () => {
  test("follows nested paths without touching the original", () => {
    const { choices } = emptyCharacter();
    const next = setChoice(choices, "backgroundFeat.list", "druid");
    expect(next.backgroundFeat?.list).toBe("druid");
    expect(choices.backgroundFeat).toBeUndefined();
  });

  test("drops what depended on the previous value", () => {
    const data = quick({ classId: "wizard", speciesId: "human" });
    const feat = setChoice(data.choices, "species.originFeat", "alert");
    expect(feat.species.originFeatChoice).toBeUndefined();
    const book = setChoice(data.choices, "spellbook", []);
    expect(book.spells).toEqual([]);
    const list = setChoice(data.choices, "backgroundFeat.list", "druid");
    expect(list.backgroundFeat?.cantrips).toEqual([]);
  });
});
