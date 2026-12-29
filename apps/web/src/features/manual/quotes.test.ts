import { describe, expect, test } from "bun:test";
import { buildResolver, fold, segment } from "./quotes";

const names = [
  { ref: "condition/grappled", name: "Agarrado" },
  { ref: "term/accion", name: "Acción" },
  { ref: "rule/acciones", name: "Acciones" },
  { ref: "term/competencia", name: "Competencia" },
  { ref: "rule/competencia", name: "Competencia" },
];

describe("quoted names", () => {
  test("fold ignores accents, case and punctuation", () => {
    expect(fold("Visión  en la Oscuridad!")).toBe("vision en la oscuridad");
  });

  test("a quote becomes a term, a feminine condition too, and the rest stays text", () => {
    const text =
      "Si estás “agarrada” puedes usar una “acción”, no “Otra cosa”.";
    const resolve = buildResolver(names, text);
    expect(segment(text, resolve)).toEqual([
      { text: "Si estás " },
      { text: "“agarrada”", ref: "condition/grappled" },
      { text: " puedes usar una " },
      { text: "“acción”", ref: "term/accion" },
      { text: ", no “Otra cosa”." },
    ]);
  });

  test("the importer's rule: a term wins, except inside the parenthesis after a chapter", () => {
    const plain = "Mira “Competencia”.";
    expect(buildResolver(names, plain)("Competencia")).toBe("term/competencia");
    const chapter = "Consulta “Cómo jugar” (“Competencia”).";
    expect(buildResolver(names, chapter)("Competencia")).toBe(
      "rule/competencia",
    );
  });

  test("a [tag] after the name is ignored", () => {
    expect(buildResolver(names, "")("Acción [Reacción]")).toBe("term/accion");
  });

  test("text without quotes is one piece", () => {
    expect(segment("Nada que ver.", buildResolver(names, ""))).toEqual([
      { text: "Nada que ver." },
    ]);
  });
});
