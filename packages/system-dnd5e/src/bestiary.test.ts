import { describe, expect, test } from "bun:test";
import { checkNumbers, parseDamage, parseEntry } from "../scripts/monsters";
import { loadBestiary } from "./content";
import { monsterSquares } from "./monsters";

const bestiary = loadBestiary();
const get = (id: string) => bestiary.find((m) => m.id === id)!;

describe("the bestiary", () => {
  test("has every creature of the index of the PDF, once", () => {
    // «Índice de perfiles», pages 2 to 4.
    expect(bestiary).toHaveLength(330);
    expect(new Set(bestiary.map((m) => m.id)).size).toBe(330);
  });

  test("has numbers that agree with each other", () => {
    expect(bestiary.flatMap(checkNumbers)).toEqual([]);
  });

  // Copied by hand from page 283.
  test("aboleth, as the book prints it", () => {
    const aboleth = get("aboleth");
    expect(aboleth).toMatchObject({
      name: { es: "Aboleth" },
      page: 283,
      kind: "Aberración Grande, legal malvada",
      armorClass: 17,
      initiative: { bonus: 7, score: 17 },
      hitPoints: { average: 150, formula: "20d10 + 40" },
      speed: "3 m, nadar 12 m",
      skills: "Historia +12, Percepción +10",
      challenge: "10",
    });
    expect(aboleth.abilities.str).toEqual({ score: 21, modifier: 5, save: 5 });
    expect(aboleth.abilities.dex).toEqual({ score: 9, modifier: -1, save: 3 });
    expect(aboleth.traits.map((t) => t.name)).toEqual([
      "Anfibio",
      "Nube mucosa",
      "Recuperación sobrenatural",
      "Resistencia legendaria (3/día o 4/día en la guarida)",
      "Telepatía inquisitiva",
    ]);
    expect(aboleth.actions.map((a) => a.name)).toEqual([
      "Ataque múltiple",
      "Tentáculo",
      "Consumir recuerdos",
      "Dominar la mente (2/día)",
    ]);
    expect(aboleth.actions[1]).toMatchObject({
      attack: 9,
      damage: [{ formula: "2d6+5", types: ["contundente"], average: 12 }],
    });
    expect(aboleth.actions[2]).toMatchObject({
      save: { ability: "int", dc: 16 },
      damage: [{ formula: "3d6", types: ["psíquico"], average: 10 }],
    });
    expect(aboleth.legendary?.intro.startsWith("Usos de")).toBe(true);
    expect(aboleth.legendary?.actions.map((a) => a.name)).toEqual([
      "Drenaje psíquico",
      "Latigazo",
    ]);
  });
});

describe("reading an entry", () => {
  test("adds up what is joined by «más» and keeps alternatives apart", () => {
    expect(
      parseDamage(
        "13 (2d8 + 4) de daño cortante más 7 (2d6) de daño de fuego.",
      ),
    ).toEqual([
      { formula: "2d8+4+2d6", types: ["cortante", "fuego"], average: 20 },
    ]);
    expect(
      parseDamage(
        "5 (1d8 + 1) de daño cortante, o 6 (1d10 + 1) de daño cortante a dos manos.",
      ).map((d) => d.formula),
    ).toEqual(["1d8+1", "1d10+1"]);
    expect(parseDamage("1 de daño perforante.")).toEqual([
      { formula: "1", types: ["perforante"], average: 1 },
    ]);
  });

  test("keeps apart what is only added on a condition", () => {
    expect(
      parseDamage(
        "5 (1d6 + 2) de daño cortante más 2 (1d4) de daño cortante si la tirada de ataque tenía ventaja.",
      ),
    ).toEqual([
      { formula: "1d6+2", types: ["cortante"], average: 5 },
      { formula: "1d4", types: ["cortante"], average: 2, ifAdvantage: true },
    ]);
    expect(
      parseDamage(
        "10 (3d6) de daño de ácido más 10 (3d6) de daño de fuego al principio de cada turno.",
      ).map((d) => d.formula),
    ).toEqual(["3d6", "3d6"]);
  });

  test("keeps the spell list in lines of its own", () => {
    const entry = parseEntry([
      "Lanzamiento de conjuros. El couatl lanza uno de los si-",
      "guientes conjuros:",
      "A voluntad: detectar magia",
      "1/día cada uno: volar,",
      "sueño",
    ]);
    expect(entry).toEqual({
      name: "Lanzamiento de conjuros",
      text: "El couatl lanza uno de los siguientes conjuros:\nA voluntad: detectar magia\n1/día cada uno: volar, sueño",
    });
  });
});

test("every creature has a size on the map", () => {
  const squares = (id: string) =>
    monsterSquares(loadBestiary().find((m) => m.id === id)!);
  expect(squares("guerrero-goblin")).toBe(1);
  expect(squares("ogro")).toBe(2);
  // A swarm is as big as the swarm, not as the creatures in it.
  expect(monsterSquares({ kind: "Enjambre Grande de bestias Diminutas" })).toBe(
    2,
  );
  for (const m of loadBestiary()) {
    expect(m.kind).toMatch(/Diminut|Pequeñ|Median|Grande|Enorme|Gargantuesc/);
  }
});
