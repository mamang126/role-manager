import { describe, expect, test } from "bun:test";
import { parseMarks, setMark, startTurn, type TurnMarks } from "./marks";

describe("marks of a turn", () => {
  const spent: TurnMarks = { turn: "c1:1", spent: ["action", "slot"] };

  test("a new turn gives everything back, the same one keeps it", () => {
    expect(startTurn(spent, "c1:2")).toEqual({ turn: "c1:2", spent: [] });
    expect(startTurn(spent, "c1:1")).toBe(spent);
    // Somebody else's turn: the reaction used there is still used.
    expect(startTurn(spent, undefined)).toBe(spent);
  });

  test("marking twice does not repeat, and it can be undone", () => {
    const bonus = setMark(spent, "bonus", true);
    expect(setMark(bonus, "bonus", true).spent).toEqual([
      "action",
      "slot",
      "bonus",
    ]);
    expect(setMark(bonus, "bonus", false)).toEqual(spent);
  });

  test("what the browser keeps is read with care", () => {
    expect(parseMarks(null)).toEqual({ spent: [] });
    expect(parseMarks("{")).toEqual({ spent: [] });
    expect(parseMarks("null")).toEqual({ spent: [] });
    expect(parseMarks('{"turn":3,"spent":["action","nada","action"]}')).toEqual(
      { spent: ["action"] },
    );
    expect(parseMarks(JSON.stringify(spent))).toEqual(spent);
  });
});
