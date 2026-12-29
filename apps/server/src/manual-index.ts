import type { ManualSearchRepository } from "@role-manager/db";
import {
  searchableText,
  type Catalog,
} from "@role-manager/system-dnd5e/content";

/**
 * Makes the search index match the bundled content. The index is a copy, so it is rebuilt only
 * when the content version changes (new release), never on a normal start.
 */
export function syncManualIndex(
  catalog: Catalog,
  search: ManualSearchRepository,
): Promise<boolean> {
  return search.sync(
    catalog.version,
    catalog.entries.map((entry) => ({
      type: entry.type,
      id: entry.id,
      title: entry.name.es,
      body: searchableText(entry),
      level: entry.type === "spell" ? entry.level : undefined,
      classes: entry.type === "spell" ? entry.classes : undefined,
    })),
  );
}
