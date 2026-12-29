import type { ContentEntry } from "./content";

export type CatalogIssue =
  | { kind: "duplicate-id"; type: string; id: string }
  | { kind: "broken-ref"; from: string; ref: string };

/**
 * Checks the whole catalog at once: no two entries of one type share an ID, and every
 * reference points at an entry that exists. Returns every problem, not only the first.
 */
export function checkCatalog(entries: readonly ContentEntry[]): CatalogIssue[] {
  const issues: CatalogIssue[] = [];
  const keys = new Set<string>();
  for (const entry of entries) {
    const key = `${entry.type}/${entry.id}`;
    if (keys.has(key)) {
      issues.push({ kind: "duplicate-id", type: entry.type, id: entry.id });
    }
    keys.add(key);
  }
  for (const entry of entries) {
    for (const ref of entry.refs) {
      if (!keys.has(ref)) {
        issues.push({
          kind: "broken-ref",
          from: `${entry.type}/${entry.id}`,
          ref,
        });
      }
    }
  }
  return issues;
}
