import { describe, expect, test } from "bun:test";
import { parseCost, parseWeightKg } from "./equipment";
import { cleanPage } from "./clean";
import { applyCorrections } from "./corrections";
import { joinParagraphs, parseGlossary } from "./glossary";

const NB = String.fromCodePoint(0x2011);
const SHY = String.fromCodePoint(0x00ad);

describe("cleanPage", () => {
  test("removes running footers and the lone page number before them", () => {
    const page = "Texto.\n\n12\n\nDocumento de referencia del sistema 5.2.1\n";
    expect(cleanPage(page).trim()).toBe("Texto.");
    expect(
      cleanPage(
        "Texto.\n\n195 Documento de referencia del sistema 5.2.1\n",
      ).trim(),
    ).toBe("Texto.");
  });

  test("joins words split with a non-breaking hyphen and a space", () => {
    expect(cleanPage(`tienes des${NB} ventaja`)).toBe("tienes desventaja");
  });

  test("keeps legitimate non-breaking hyphens as normal hyphens", () => {
    expect(cleanPage(`licencia CC${NB}BY${NB}4.0`)).toBe("licencia CC-BY-4.0");
  });

  test("removes soft hyphens with or without a following space", () => {
    expect(cleanPage(`c${SHY} ontra y d${SHY}iversas`)).toBe(
      "contra y diversas",
    );
  });
});

describe("parseGlossary", () => {
  const page = [
    "Acción",
    "En tu turno, puedes llevar a cabo una acción.",
    "",
    "Atacar Ayudar Buscar",
    "",
    "Agarrado [estado]",
    "Mientras tengas el estado de agarrado, tendrás efectos.",
    "Velocidad 0. Tu velocidad es 0.",
    "Agarrar",
    "Una criatura puede agarrar a otra.",
  ].join("\n");

  test("splits entries at headings, with their tag, and ignores list rows", () => {
    const { entries } = parseGlossary([page], 1, 1);
    expect(entries.map((e) => [e.heading, e.tag])).toEqual([
      ["Acción", undefined],
      ["Agarrado", "estado"],
      ["Agarrar", undefined],
    ]);
    expect(entries[0]?.paragraphs).toEqual([
      "En tu turno, puedes llevar a cabo una acción.",
      "Atacar Ayudar Buscar",
    ]);
    expect(entries[1]?.paragraphs).toHaveLength(2);
    expect(entries[1]?.page).toBe(1);
  });

  test("reports text before the first heading instead of dropping it", () => {
    const { orphans } = parseGlossary(
      ["Sin título.\n\nAcción\nEn tu turno hay una acción."],
      1,
      1,
    );
    expect(orphans).toEqual(["Sin título."]);
  });
});

describe("joinParagraphs", () => {
  test("rejoins a sentence cut by a page break, and keeps real paragraphs apart", () => {
    expect(
      joinParagraphs([
        "Una criatura debe tener una mano libre. Algunos perfiles permiten que una",
        "",
        "criatura agarre a otra.",
        "Otro párrafo.",
      ]),
    ).toEqual([
      "Una criatura debe tener una mano libre. Algunos perfiles permiten que una criatura agarre a otra.",
      "Otro párrafo.",
    ]);
  });
});

describe("applyCorrections", () => {
  const one = {
    entry: "condition/x",
    field: "text.es",
    find: ". B.",
    replace: ".\n\nB.",
    reason: "motivo",
  };

  test("applies the corrections of that entry and field only", () => {
    expect(applyCorrections("condition/x", "text.es", "A. B. C.", [one])).toBe(
      "A.\n\nB. C.",
    );
    expect(applyCorrections("condition/y", "text.es", "A. B. C.", [one])).toBe(
      "A. B. C.",
    );
  });

  test("fails when the text to correct is no longer in the source", () => {
    expect(() =>
      applyCorrections("condition/x", "text.es", "otra cosa", [one]),
    ).toThrow(/does not apply/);
  });

  test("requires a reason", () => {
    expect(() =>
      applyCorrections("condition/x", "text.es", "A. B.", [
        { ...one, reason: " " },
      ]),
    ).toThrow(/no reason/);
  });
});

describe("cleanPage, plain hyphens", () => {
  test("joins a word split with a plain hyphen at the end of a line", () => {
    expect(cleanPage("lanzamiento de conju-\nros del")).toBe(
      "lanzamiento de conjuros del",
    );
  });

  test("keeps a hyphen that is not at the end of a line", () => {
    expect(cleanPage("ataque-relámpago")).toBe("ataque-relámpago");
  });
});

describe("equipment numbers", () => {
  test("weights become kilograms", () => {
    expect(parseWeightKg("0,5 kg")).toBe(0.5);
    expect(parseWeightKg("125 g")).toBe(0.125);
    expect(parseWeightKg("22,5 kg")).toBe(22.5);
    expect(parseWeightKg("—")).toBeUndefined();
    expect(parseWeightKg("Variable")).toBeUndefined();
  });

  test("prices keep the amount and the coin", () => {
    expect(parseCost("25 po")).toEqual({ amount: 25, coin: "gp" });
    expect(parseCost("5 pc")).toEqual({ amount: 5, coin: "cp" });
    expect(parseCost("2 pp")).toEqual({ amount: 2, coin: "sp" });
    expect(parseCost("1500 po")).toEqual({ amount: 1500, coin: "gp" });
    expect(parseCost("Variable")).toBeUndefined();
  });
});
