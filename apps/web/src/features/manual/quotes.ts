/**
 * Finds, inside the plain text of an entry, the names in quotes that point to other entries.
 * The importer (`scripts/links.ts`) records the entries a text names in `refs`; it does not
 * record where. This repeats its matching on the client with the same rules, restricted to the
 * entry's own `refs`, so a quote becomes a tappable term exactly when the importer linked it.
 */

export interface RefName {
  /** `type/id`. */
  ref: string;
  name: string;
}

export type Segment = { text: string; ref?: string };

const QUOTE = /“([^“”]{2,60})”/g;
// «“Cómo jugar” (“Acciones”)»: the quotes inside the parenthesis name sections of a chapter.
const CHAPTER_SECTIONS =
  /“(?:Cómo jugar|Creación de personajes|Conjuros|Equipo)” \(([^)]*)\)/g;

/** Lowercase, without accents, punctuation as single spaces. Same as the importer's `fold`. */
export function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, " ")
    .trim();
}

const PRIORITY = ["condition", "term", "rule"];

/** The entry a quoted name points to, given the whole text of the entry the quote is in. */
export function buildResolver(
  names: readonly RefName[],
  fullText: string,
): (quote: string) => string | undefined {
  const byName = new Map<string, string[]>();
  const add = (key: string, ref: string) =>
    byName.set(key, [...(byName.get(key) ?? []), ref]);
  for (const { ref, name } of names) {
    add(fold(name), ref);
    // A condition can be quoted in its feminine form: «agarrada».
    if (ref.startsWith("condition/") && name.endsWith("o")) {
      add(fold(`${name.slice(0, -1)}a`), ref);
    }
  }
  const sectionQuotes = new Set<string>();
  for (const m of fullText.matchAll(CHAPTER_SECTIONS)) {
    for (const q of (m[1] ?? "").matchAll(/“([^”]+)”/g)) {
      sectionQuotes.add(q[1] ?? "");
    }
  }
  return (quote) => {
    const clean = quote.replace(/ \[[^\]]+\]$/, "");
    const candidates = byName.get(fold(clean));
    if (!candidates) return undefined;
    const order = sectionQuotes.has(clean) ? ["rule", "term"] : PRIORITY;
    for (const type of order) {
      const found = candidates.find((c) => c.startsWith(`${type}/`));
      if (found) return found;
    }
    return undefined;
  };
}

/** Cuts `text` into plain pieces and quoted names that resolve to an entry. */
export function segment(
  text: string,
  resolve: (quote: string) => string | undefined,
  conditions: readonly RefName[] = [],
): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  for (const m of text.matchAll(QUOTE)) {
    const ref = resolve(m[1] ?? "");
    if (!ref || m.index === undefined) continue;
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    out.push({ text: m[0], ref });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return conditions.length === 0
    ? out
    : out.flatMap((s) => linkConditions(s, conditions));
}

/**
 * Conditions are not quoted in the text: the importer links them when the text says «el estado
 * de incapacitado» (`scripts/conditions.ts`, `mentionPattern`). The same pattern finds the word.
 */
function conditionPattern(name: string): RegExp {
  if (name === "Cansancio") return /\b(?:nivel(?:es)? de )?(cansancio)\b/gi;
  const stem = name.endsWith("o")
    ? `${name.slice(0, -1).toLowerCase()}[oa]s?`
    : name.toLowerCase();
  return new RegExp(`(?<=estados?\\s[^.]{0,40}\\b)(${stem})\\b`, "gi");
}

function linkConditions(
  piece: Segment,
  conditions: readonly RefName[],
): Segment[] {
  if (piece.ref) return [piece];
  let parts: Segment[] = [piece];
  for (const { ref, name } of conditions) {
    parts = parts.flatMap((part) => {
      if (part.ref) return [part];
      const out: Segment[] = [];
      let last = 0;
      for (const m of part.text.matchAll(conditionPattern(name))) {
        if (m.index === undefined) continue;
        const start = m.index + m[0].length - (m[1] ?? m[0]).length;
        if (start > last) out.push({ text: part.text.slice(last, start) });
        out.push({ text: m[1] ?? m[0], ref });
        last = start + (m[1] ?? m[0]).length;
      }
      if (last === 0) return [part];
      if (last < part.text.length) out.push({ text: part.text.slice(last) });
      return out;
    });
  }
  return parts;
}
