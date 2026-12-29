import { describe, expect, test } from "bun:test";
import { parseGuideLinks } from "./guide";

describe("parseGuideLinks", () => {
  test("cuts a paragraph into text and links", () => {
    expect(
      parseGuideLinks("Tira [ventaja](term/ventaja) o [más](rule/x-y) y ya."),
    ).toEqual([
      { text: "Tira " },
      { text: "ventaja", type: "term", id: "ventaja" },
      { text: " o " },
      { text: "más", type: "rule", id: "x-y" },
      { text: " y ya." },
    ]);
  });

  test("brackets that are not links stay as text", () => {
    expect(parseGuideLinks("Mira [esto] y (aquello).")).toEqual([
      { text: "Mira [esto] y (aquello)." },
    ]);
  });
});
