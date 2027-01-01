import { describe, expect, test } from "bun:test";
import { sortByDifficulty } from "./optionOrder";

const option = (
  name: string,
  complexity?: "low" | "medium" | "high",
  recommended = false,
) => ({ name, complexity, recommended });

describe("sortByDifficulty", () => {
  test("goes from low to high, the recommended one first, then by name in Spanish", () => {
    const sorted = sortByDifficulty([
      option("Mago", "high"),
      option("Guerrero", "low", true),
      option("Bardo", "medium"),
      option("Ártico", "low"),
      option("Zurdo", "low"),
      option("Clérigo", "medium"),
      option("Ñandú", "medium"),
      option("Druida", "high"),
    ]);
    expect(sorted.map((o) => o.name)).toEqual([
      "Guerrero",
      "Ártico",
      "Zurdo",
      "Bardo",
      "Clérigo",
      "Ñandú",
      "Druida",
      "Mago",
    ]);
  });

  test("the recommended one only leads its own difficulty", () => {
    const sorted = sortByDifficulty([
      option("Bardo", "medium"),
      option("Mago", "high", true),
    ]);
    expect(sorted.map((o) => o.name)).toEqual(["Bardo", "Mago"]);
  });

  test("keeps the order of options without difficulty and does not change the input", () => {
    const input = [option("Zeta"), option("Alfa")];
    const sorted = sortByDifficulty(input);
    expect(sorted.map((o) => o.name)).toEqual(["Zeta", "Alfa"]);
    expect(sorted).not.toBe(input);
  });
});
