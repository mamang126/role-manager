import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createTestApp, type TestApp } from "./test-helpers";

let t: TestApp;
let cookie: string;

beforeAll(async () => {
  t = createTestApp();
  cookie = (await t.register("manual@example.com")).cookie;
});
afterAll(() => t.close());

const get = (path: string) => t.call(cookie, "GET", `/api/manual${path}`);
const json = async <T>(path: string) => (await get(path)).json() as Promise<T>;

interface Summary {
  type: string;
  id: string;
  name: string;
  level?: number;
  classes?: string[];
  category?: string;
}

describe("manual API", () => {
  test("needs a session", async () => {
    for (const path of ["/categories", "/entries", "/search?q=luz"]) {
      const res = await t.call(undefined, "GET", `/api/manual${path}`);
      expect(res.status).toBe(401);
    }
  });

  test("categories give the count of each type and the rules chapters", async () => {
    const body = await json<{
      types: { type: string; count: number }[];
      ruleCategories: { id: string; count: number }[];
    }>("/categories");
    const count = (type: string) =>
      body.types.find((x) => x.type === type)?.count;
    expect(count("spell")).toBe(84);
    expect(count("condition")).toBe(15);
    expect(count("rule")).toBe(45);
    expect(body.ruleCategories.map((c) => c.id)).toEqual(
      expect.arrayContaining(["como-jugar"]),
    );
    expect(body.ruleCategories.reduce((n, c) => n + c.count, 0)).toBe(45);
  });

  test("lists filter by type, class, level and category, without the text", async () => {
    const cantrips = await json<Summary[]>("/entries?type=spell&level=0");
    expect(cantrips).toHaveLength(27);
    expect("text" in cantrips[0]!).toBe(false);
    const bard = await json<Summary[]>("/entries?type=spell&class=bard");
    expect(bard).toHaveLength(10 + 23);
    expect(bard.every((s) => s.classes?.includes("bard"))).toBe(true);
    const bardCantrips = await json<Summary[]>(
      "/entries?type=spell&class=bard&level=0",
    );
    expect(bardCantrips.map((s) => s.name)).toContain("Burla dañina");
    const chapter = await json<Summary[]>(
      "/entries?type=rule&category=como-jugar",
    );
    expect(chapter.length).toBeGreaterThan(10);
    expect(chapter.every((s) => s.category === "como-jugar")).toBe(true);
  });

  test("a detail has the whole entry and an unknown one is 404", async () => {
    const res = await get("/entries/condition/blinded");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      type: "condition",
      id: "blinded",
      name: { es: "Cegado" },
    });
    expect((await get("/entries/condition/nope")).status).toBe(404);
    expect((await get("/entries/nope/blinded")).status).toBe(404);
    expect((await get("/entries/condition/..%2Fx")).status).toBe(404);
  });

  test("«vision» finds «visión»; accents and case do not matter", async () => {
    const plain = await json<Summary[]>("/search?q=vision");
    const accented = await json<Summary[]>("/search?q=VISI%C3%93N");
    expect(plain.length).toBeGreaterThan(0);
    expect(accented.map((s) => s.id)).toEqual(plain.map((s) => s.id));
    expect(plain.map((s) => s.name.toLowerCase())).toEqual(
      expect.arrayContaining([expect.stringContaining("visión")]),
    );
  });

  test("a name is found by its prefix, first, and filters narrow the results", async () => {
    const prefix = await json<Summary[]>("/search?q=proyec");
    expect(prefix[0]).toMatchObject({ type: "spell", id: "magic-missile" });
    const onlySpells = await json<Summary[]>("/search?q=fuego&type=spell");
    expect(onlySpells.length).toBeGreaterThan(0);
    expect(onlySpells.every((s) => s.type === "spell")).toBe(true);
    const wizardCantrips = await json<Summary[]>(
      "/search?q=luz&type=spell&class=wizard&level=0",
    );
    expect(wizardCantrips.map((s) => s.id)).toContain("light");
    expect(wizardCantrips.every((s) => s.level === 0)).toBe(true);
    const limited = await json<Summary[]>("/search?q=a&limit=3");
    expect(limited.length).toBeLessThanOrEqual(3);
  });

  test("FTS5 special characters never cause an error", async () => {
    for (const q of [
      '"',
      "*",
      "-",
      "(",
      "a AND",
      "NEAR(luz",
      "title:luz",
      "^",
    ]) {
      const res = await get(`/search?q=${encodeURIComponent(q)}`);
      expect(res.status).toBe(200);
      expect(await res.json()).toBeInstanceOf(Array);
    }
    expect(await json<Summary[]>("/search?q=")).toEqual([]);
  });

  test("a bad filter is a 400, not a crash", async () => {
    expect((await get("/entries?level=99")).status).toBe(400);
    expect((await get("/entries?type=%27%3B")).status).toBe(400);
    expect((await get("/search?q=luz&limit=0")).status).toBe(400);
  });

  test("the guide comes with sections whose links all exist in the manual", async () => {
    const guide = await json<{
      title: string;
      sections: { id: string; paragraphs: string[] }[];
    }>("/guide");
    expect(guide.title).toBe("Tu primera partida");
    const links = guide.sections
      .flatMap((s) => s.paragraphs)
      .flatMap((p) => [...p.matchAll(/\]\(([a-z]+\/[a-z0-9-]+)\)/g)])
      .map((m) => m[1]!);
    expect(links.length).toBeGreaterThan(20);
    for (const link of new Set(links)) {
      expect((await get(`/entries/${link}`)).status).toBe(200);
    }
  });
});
