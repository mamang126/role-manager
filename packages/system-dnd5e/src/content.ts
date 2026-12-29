import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { validateEntries } from "./index";
import { z } from "zod";
import type { Entry, EntryType } from "./schemas";

/** Spanish names of the IDs entries store, as the PDF writes them (see `scripts/vocabulary.ts`). */
export const vocabularySchema = z.object({
  abilities: z.record(z.string(), z.string()),
  skills: z.record(z.string(), z.string()),
  schools: z.record(z.string(), z.string()),
  damageTypes: z.record(z.string(), z.string()),
  mastery: z.record(z.string(), z.string()),
});
export type Vocabulary = z.infer<typeof vocabularySchema>;

/** Server-side loader of the bundled content. Not for the web: it reads the files from disk. */

const FILES = [
  "conditions",
  "backgrounds",
  "species",
  "feats",
  "classes",
  "equipment",
  "spells",
  "terms",
  "rules",
] as const;

/** What a list shows about an entry: enough to choose, without the text. */
export interface EntrySummary {
  type: EntryType;
  id: string;
  name: string;
  page: number;
  level?: number;
  school?: string;
  classes?: string[];
  category?: string;
  kind?: string;
}

export interface Catalog {
  /** Changes whenever the content does; the search index is rebuilt when it differs. */
  version: string;
  entries: readonly Entry[];
  vocabulary: Vocabulary;
  get(type: string, id: string): Entry | undefined;
}

/** Text the search looks into: every string of the entry except IDs, types and references. */
export function searchableText(entry: Entry): string {
  const parts: string[] = [];
  const walk = (value: unknown, key?: string): void => {
    if (key === "id" || key === "type" || key === "refs") return;
    if (typeof value === "string") {
      // IDs and enum values («transmutation», «feat/magic-initiate») are not words to search.
      if (!/^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)?$/.test(value)) {
        parts.push(value);
      }
    } else if (Array.isArray(value)) value.forEach((v) => walk(v));
    else if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) walk(v, k);
    }
  };
  walk(entry);
  return parts.join("\n");
}

export function summarize(entry: Entry): EntrySummary {
  const summary: EntrySummary = {
    type: entry.type,
    id: entry.id,
    name: entry.name.es,
    page: entry.page,
  };
  if (entry.type === "spell") {
    summary.level = entry.level;
    summary.school = entry.school;
    summary.classes = entry.classes;
  }
  if (entry.type === "rule" || entry.type === "feat") {
    summary.category = entry.category;
  }
  if (entry.type === "equipment") summary.kind = entry.kind;
  return summary;
}

let cached: Catalog | undefined;

/** Reads, validates and indexes the content once. Throws if the content is not valid. */
export function loadCatalog(): Catalog {
  if (cached) return cached;
  const hash = createHash("sha256");
  const raw: unknown[] = [];
  for (const file of FILES) {
    const text = readFileSync(
      new URL(`../content/es/${file}.json`, import.meta.url),
      "utf8",
    );
    hash.update(text);
    raw.push(...(JSON.parse(text) as unknown[]));
  }
  const result = validateEntries(raw);
  if (!result.ok) {
    throw new Error(`Invalid manual content:\n${result.errors.join("\n")}`);
  }
  const byKey = new Map(result.entries.map((e) => [`${e.type}/${e.id}`, e]));
  cached = {
    version: hash.digest("hex"),
    entries: result.entries,
    vocabulary: vocabularySchema.parse(
      JSON.parse(
        readFileSync(
          new URL("../content/es/vocabulary.json", import.meta.url),
          "utf8",
        ),
      ),
    ),
    get: (type, id) => byKey.get(`${type}/${id}`),
  };
  return cached;
}
