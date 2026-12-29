import { CONDITION_IDS } from "./conditions";
import { fold } from "./terms";

interface Linkable {
  type: string;
  id: string;
  name: { es: string };
  text: { es: string };
  refs: string[];
}

/** Names that a quote can point to, by kind of entry. Keys are folded names. */
export interface NameIndex {
  term: Map<string, string>;
  condition: Map<string, string>;
  rule: Map<string, string>;
}

export function buildNameIndex(
  terms: readonly Linkable[],
  rules: readonly Linkable[],
): NameIndex {
  const index: NameIndex = {
    term: new Map(),
    condition: new Map(),
    rule: new Map(),
  };
  for (const t of terms) index.term.set(fold(t.name.es), `term/${t.id}`);
  for (const r of rules) index.rule.set(fold(r.name.es), `rule/${r.id}`);
  // A condition can be quoted in its feminine form: «agarrada».
  for (const [name, id] of Object.entries(CONDITION_IDS)) {
    index.condition.set(fold(name), `condition/${id}`);
    if (name.endsWith("o")) {
      index.condition.set(fold(`${name.slice(0, -1)}a`), `condition/${id}`);
    }
  }
  return index;
}

/** «“Cómo jugar” (“Acciones”)»: the quotes inside the parenthesis name sections of the chapter. */
const CHAPTER_SECTIONS =
  /“(?:Cómo jugar|Creación de personajes|Conjuros|Equipo)” \(([^)]*)\)/g;

export interface Linked<T> {
  entries: T[];
  /** Names in quotes that match no entry: chapters of the document, or terms of the old rules. */
  unmatched: string[];
}

/**
 * Adds to `refs` every entry that the text names between quotes. A name inside the
 * parenthesis after a chapter («“Cómo jugar” (“Combate”)») is a section of the rules; any
 * other name is a glossary term or a condition, and a section of the rules if there is no such
 * term.
 */
export function addLinks<T extends Linkable>(
  entries: readonly T[],
  index: NameIndex,
): Linked<T> {
  const unmatched = new Set<string>();
  const linked = entries.map((entry) => {
    const self = `${entry.type}/${entry.id}`;
    const refs = new Set(entry.refs);
    const sectionQuotes = new Set<string>();
    for (const m of entry.text.es.matchAll(CHAPTER_SECTIONS)) {
      for (const q of (m[1] ?? "").matchAll(/“([^”]+)”/g)) {
        sectionQuotes.add(q[1] ?? "");
      }
    }
    for (const m of entry.text.es.matchAll(/“([^“”]{2,60})”/g)) {
      const quoted = (m[1] ?? "").replace(/ \[[^\]]+\]$/, "");
      const key = fold(quoted);
      const ref = sectionQuotes.has(quoted)
        ? (index.rule.get(key) ?? index.term.get(key))
        : (index.condition.get(key) ??
          index.term.get(key) ??
          index.rule.get(key));
      if (ref === self) continue;
      if (ref) refs.add(ref);
      else unmatched.add(quoted);
    }
    return { ...entry, refs: [...refs].sort() };
  });
  return { entries: linked, unmatched: [...unmatched].sort() };
}
