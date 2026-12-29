import type { Term } from "../src/schemas";
import { applyCorrections } from "./corrections";
import type { GlossaryEntry } from "./glossary";

/**
 * Term IDs are the Spanish name without accents, in kebab-case («Ataque de conjuro» →
 * `ataque-de-conjuro`). The SRD prints no IDs and nothing refers to a term from a character
 * sheet, so inventing about 190 English names would be inventing content (D-54).
 */
export function slug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Lowercase, no accents, no trailing gender: to compare a quoted name with a heading. */
export function fold(name: string): string {
  return slug(name).replace(/-/g, " ");
}

/** Headings of the glossary that are not a term: a section title. */
const SECTION_TITLES = new Set(["Definiciones de las reglas"]);
/**
 * The abbreviations table of the first entry is cut by a page column and the end of it looks
 * like a heading («R Ritual S Componente»). Its text belongs to «Convenciones del glosario».
 */
const CONTINUES_PREVIOUS = /^R Ritual S Componente/;

export interface TermsImport {
  terms: Term[];
  problems: string[];
}

export function importTerms(entries: readonly GlossaryEntry[]): TermsImport {
  const problems: string[] = [];
  const merged: GlossaryEntry[] = [];
  for (const e of entries) {
    if (e.tag === "estado") continue; // Imported as conditions.
    if (SECTION_TITLES.has(e.heading)) continue;
    const previous = merged.at(-1);
    if (previous && CONTINUES_PREVIOUS.test(e.heading)) {
      previous.paragraphs.push(...[e.heading, ...e.paragraphs]);
      continue;
    }
    merged.push({ ...e, paragraphs: [...e.paragraphs] });
  }

  const ids = new Set<string>();
  for (const e of merged) {
    const id = slug(e.heading);
    if (ids.has(id)) problems.push(`Two glossary entries get the ID ${id}`);
    ids.add(id);
  }

  const terms: Term[] = merged.map((e) => {
    const id = slug(e.heading);
    const text = applyCorrections(
      `term/${id}`,
      "text.es",
      e.paragraphs.join("\n\n"),
    );
    return {
      type: "term",
      id,
      name: { es: e.heading },
      page: e.page,
      refs: [],
      text: { es: text },
    };
  });
  return {
    terms,
    problems,
  };
}
