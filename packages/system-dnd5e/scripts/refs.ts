import { CONDITION_IDS, mentionPattern } from "./conditions";

/** `condition/<id>` for every condition the text names («tengas el estado de incapacitado»). */
export function conditionRefs(text: string, except?: string): string[] {
  const refs = new Set<string>();
  for (const [name, id] of Object.entries(CONDITION_IDS)) {
    if (id !== except && mentionPattern(name).test(text)) {
      refs.add(`condition/${id}`);
    }
  }
  return [...refs].sort();
}

/** The refs of an entry: the conditions its texts mention, plus the ones it already had. */
export function withConditionRefs<T extends { refs: string[] }>(
  entry: T,
  texts: readonly string[],
): T {
  const refs = new Set([...entry.refs, ...conditionRefs(texts.join("\n"))]);
  return { ...entry, refs: [...refs].sort() };
}
