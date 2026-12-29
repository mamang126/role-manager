import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabaseHandle } from "./index";
import { toMatchQuery, type ManualDocument } from "./manual-search";

const docs: ManualDocument[] = [
  {
    type: "condition",
    id: "blinded",
    title: "Cegado",
    body: "Sin visión: no puedes ver.",
  },
  {
    type: "term",
    id: "vision-en-la-oscuridad",
    title: "Visión en la oscuridad",
    body: "Ves en la penumbra.",
  },
  {
    type: "spell",
    id: "magic-missile",
    title: "Proyectil mágico",
    body: "Tres dardos de energía.",
    level: 1,
    classes: ["sorcerer", "wizard"],
  },
  {
    type: "spell",
    id: "light",
    title: "Luz",
    body: "Un objeto emite luz.",
    level: 0,
    classes: ["bard", "cleric", "sorcerer", "wizard"],
  },
  {
    type: "rule",
    id: "ventaja",
    title: "Ventaja y desventaja",
    body: "Tira dos d20.",
  },
];

function open() {
  return openDatabaseHandle(":memory:").manualSearch;
}

const ids = (hits: { type: string; id: string }[]) =>
  hits.map((h) => `${h.type}/${h.id}`);

describe("manual search", () => {
  test("«vision» finds «visión», and case does not matter", async () => {
    const search = open();
    await search.sync("v1", docs);
    expect(ids(await search.search("vision"))).toEqual(
      expect.arrayContaining([
        "condition/blinded",
        "term/vision-en-la-oscuridad",
      ]),
    );
    expect(ids(await search.search("VISIÓN"))).toContain(
      "term/vision-en-la-oscuridad",
    );
    expect(ids(await search.search("magico"))).toEqual(["spell/magic-missile"]);
  });

  test("matches prefixes and ranks titles before bodies", async () => {
    const search = open();
    await search.sync("v1", docs);
    expect(ids(await search.search("proyec"))).toEqual(["spell/magic-missile"]);
    // «luz» is the title of one spell and only in the body of the other entries.
    expect((await search.search("luz"))[0]).toEqual({
      type: "spell",
      id: "light",
    });
  });

  test("filters by type, class and level; a class ID is not matched by a longer one", async () => {
    const search = open();
    await search.sync("v1", docs);
    expect(ids(await search.search("luz", { types: ["rule"] }))).toEqual([]);
    expect(
      ids(await search.search("objeto", { classId: "wizard", level: 0 })),
    ).toEqual(["spell/light"]);
    expect(await search.search("objeto", { classId: "wiz" })).toEqual([]);
    expect(await search.search("dardos", { level: 0 })).toEqual([]);
  });

  test("FTS5 operators and punctuation are plain text, never an error", async () => {
    const search = open();
    await search.sync("v1", docs);
    for (const query of [
      '"',
      '""',
      "*",
      "-",
      "(",
      "a AND",
      "OR luz",
      "NEAR(luz",
      "title:luz",
      "luz^",
      "'; DROP TABLE manual_fts; --",
      "   ",
      "",
      "¿ventaja?",
    ]) {
      await expect(search.search(query)).resolves.toBeInstanceOf(Array);
    }
    expect(ids(await search.search("¿ventaja?"))).toEqual(["rule/ventaja"]);
    // Every word must match (AND), so an operator typed by hand is just one more word.
    expect(await search.search("OR luz")).toEqual([]);
    expect(ids(await search.search("luz -"))).toContain("spell/light");
  });

  test("rebuilds only when the version changes", async () => {
    const search = open();
    expect(await search.sync("v1", docs)).toBe(true);
    expect(await search.sync("v1", [])).toBe(false);
    expect(ids(await search.search("luz"))).toContain("spell/light");
    expect(await search.sync("v2", docs.slice(0, 1))).toBe(true);
    expect(await search.search("luz")).toEqual([]);
    expect(ids(await search.search("cegado"))).toEqual(["condition/blinded"]);
  });

  test("the index survives reopening the database", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "rm-fts-")), "db.sqlite");
    const first = openDatabaseHandle(path);
    expect(await first.manualSearch.sync("v1", docs)).toBe(true);
    await first.settings.close();
    const second = openDatabaseHandle(path);
    expect(await second.manualSearch.sync("v1", docs)).toBe(false);
    expect(ids(await second.manualSearch.search("luz"))).toContain(
      "spell/light",
    );
    await second.settings.close();
  });

  test("toMatchQuery quotes every word as a prefix and caps their number", () => {
    expect(toMatchQuery("  bola de fuego ")).toBe('"bola"* "de"* "fuego"*');
    expect(toMatchQuery('x" OR "y')).toBe('"x"* "OR"* "y"*');
    expect(toMatchQuery("***")).toBeUndefined();
    expect(toMatchQuery("a b c d e f g h i j")?.split(" ")).toHaveLength(8);
  });
});
