import { describe, expect, test } from "bun:test";
import { parseBlocks } from "./blocks";

describe("parseBlocks", () => {
  test("paragraphs, headings and bullet lists", () => {
    expect(
      parseBlocks(
        "Introducción\n\nEsto es una frase completa.\n\n• Uno\n\n• Dos\n\nOtra frase.",
      ),
    ).toEqual([
      { kind: "heading", text: "Introducción" },
      { kind: "paragraph", text: "Esto es una frase completa." },
      { kind: "list", items: ["Uno", "Dos"] },
      { kind: "paragraph", text: "Otra frase." },
    ]);
  });

  test("a table takes the line before it as its caption", () => {
    const blocks = parseBlocks(
      "La tabla resume las clases.\n\nResumen de las clases\n\nClase | Preferencia\nBárbaro | Batalla\nBardo | Actuación",
    );
    expect(blocks).toEqual([
      { kind: "paragraph", text: "La tabla resume las clases." },
      {
        kind: "table",
        caption: "Resumen de las clases",
        header: ["Clase", "Preferencia"],
        rows: [
          ["Bárbaro", "Batalla"],
          ["Bardo", "Actuación"],
        ],
      },
    ]);
  });

  test("a sentence before a table is not taken as its caption", () => {
    const blocks = parseBlocks("Mira esto a continuación:\n\nA | B\n1 | 2");
    expect(blocks.map((b) => b.kind)).toEqual(["paragraph", "table"]);
    expect(blocks[1]).toMatchObject({ caption: undefined });
  });

  test("a last short line without a period is text, not a heading", () => {
    expect(parseBlocks("Frase.\n\nFin")).toEqual([
      { kind: "paragraph", text: "Frase." },
      { kind: "paragraph", text: "Fin" },
    ]);
  });

  test("text with markup stays text: nothing is interpreted", () => {
    const blocks = parseBlocks("<script>alert(1)</script> y **negrita**.");
    expect(blocks).toEqual([
      { kind: "paragraph", text: "<script>alert(1)</script> y **negrita**." },
    ]);
  });
});
