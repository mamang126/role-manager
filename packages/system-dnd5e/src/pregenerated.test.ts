import { describe, expect, test } from "bun:test";
import { characterSchema } from "./character";
import { loadCatalog } from "./content";
import { validateCharacter } from "./engine/validate";
import { buildPregenerated, PREGENERATED } from "./pregenerated";

const rules = loadCatalog();

describe("ready-made characters", () => {
  test("there is one for every class", () => {
    expect(PREGENERATED.map((p) => p.classId).sort()).toEqual(
      Object.keys(rules.creation.classes).sort(),
    );
  });

  test.each(PREGENERATED)(
    "$name ($classId) is valid and equipped",
    (preset) => {
      const data = buildPregenerated(preset.classId, rules)!;
      expect(validateCharacter(data, rules)).toEqual([]);
      expect(characterSchema.parse(data)).toEqual(data);
      expect(data.state?.inventory.length).toBeGreaterThan(0);
    },
  );
});
