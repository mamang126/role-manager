import { checkCatalog, type CatalogIssue } from "@role-manager/game-system";
import { entrySchema, type Entry } from "./schemas";

export * from "./schemas";
export * from "./monsters";
export * from "./attack";
export * from "./character";
export * from "./engine/context";
export * from "./engine/inventory";
export * from "./engine/options";
export * from "./engine/sheet";
export * from "./engine/spells";
export * from "./engine/validate";
export * from "./engine/play";
export * from "./engine/rolls";
export * from "./engine/effects";
export * from "./engine/turn";
export * from "./engine/recommend";
export * from "./engine/view";
export * from "./changes";
export * from "./pregenerated";

/** Parses raw JSON entries and checks IDs and references across the whole catalog. */
export function validateEntries(
  raw: readonly unknown[],
): { ok: true; entries: Entry[] } | { ok: false; errors: string[] } {
  const entries: Entry[] = [];
  const errors: string[] = [];
  raw.forEach((item, index) => {
    const parsed = entrySchema.safeParse(item);
    if (parsed.success) entries.push(parsed.data);
    else errors.push(`entry ${index}: ${parsed.error.message}`);
  });
  const describe = (issue: CatalogIssue) =>
    issue.kind === "duplicate-id"
      ? `duplicate id ${issue.type}/${issue.id}`
      : `broken reference ${issue.ref} in ${issue.from}`;
  errors.push(...checkCatalog(entries).map(describe));
  return errors.length === 0 ? { ok: true, entries } : { ok: false, errors };
}
