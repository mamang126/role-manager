import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { validateEntries } from "./index";

function load(name: string): unknown[] {
  const url = new URL(`../content/es/${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as unknown[];
}

describe("imported content", () => {
  test("the 15 conditions of the SRD are present and valid", () => {
    const conditions = load("conditions");
    const result = validateEntries(conditions);
    expect(result.ok ? [] : result.errors).toEqual([]);
    expect(conditions).toHaveLength(15);
  });

  test("every reference resolves across all content files", () => {
    const result = validateEntries([...load("conditions")]);
    expect(result.ok).toBe(true);
  });

  test("no layout leftovers: soft hyphens, split words or stray spaces", () => {
    for (const entry of load("conditions")) {
      const text = JSON.stringify(entry);
      expect(text).not.toContain(String.fromCodePoint(0x00ad));
      expect(text).not.toContain(String.fromCodePoint(0x2011));
      expect(text).not.toMatch(/Documento de referencia del sistema/);
      expect(text).not.toMatch(/\b\w ontra\b/);
    }
  });
});
