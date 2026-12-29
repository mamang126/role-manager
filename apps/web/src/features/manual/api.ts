import type { Entry } from "@role-manager/system-dnd5e";
import type {
  EntrySummary,
  Vocabulary,
} from "@role-manager/system-dnd5e/content";
import { queryOptions } from "@tanstack/react-query";
import { api } from "../../lib/api";

export type { Entry, EntrySummary, Vocabulary };

export interface Categories {
  types: { type: string; count: number }[];
  ruleCategories: { id: string; count: number }[];
}

export interface ListFilters {
  type?: string;
  class?: string;
  category?: string;
  level?: number;
}

function queryString(params: object) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  const text = query.toString();
  return text === "" ? "" : `?${text}`;
}

// The content only changes with a release, so it is cached until the page is reloaded.
const stable = { staleTime: Infinity, gcTime: Infinity } as const;

export const categoriesQuery = queryOptions({
  queryKey: ["manual", "categories"],
  queryFn: () => api<Categories>("GET", "/api/manual/categories"),
  ...stable,
});

export interface GuideContent {
  title: string;
  intro: string;
  sections: { id: string; title: string; paragraphs: string[] }[];
}

export const guideQuery = queryOptions({
  queryKey: ["manual", "guide"],
  queryFn: () => api<GuideContent>("GET", "/api/manual/guide"),
  ...stable,
});

export const vocabularyQuery = queryOptions({
  queryKey: ["manual", "vocabulary"],
  queryFn: () => api<Vocabulary>("GET", "/api/manual/vocabulary"),
  ...stable,
});

/** Every entry, without its text: names for links, class filters and cross references. */
export const allEntriesQuery = queryOptions({
  queryKey: ["manual", "entries"],
  queryFn: () => api<EntrySummary[]>("GET", "/api/manual/entries"),
  ...stable,
});

export const entriesQuery = (filters: ListFilters) =>
  queryOptions({
    queryKey: ["manual", "entries", filters],
    queryFn: () =>
      api<EntrySummary[]>("GET", `/api/manual/entries${queryString(filters)}`),
    ...stable,
  });

export const entryQuery = (type: string, id: string) =>
  queryOptions({
    queryKey: ["manual", "entry", type, id],
    queryFn: () =>
      api<Entry>(
        "GET",
        `/api/manual/entries/${encodeURIComponent(type)}/${encodeURIComponent(id)}`,
      ),
    ...stable,
  });

export const searchQuery = (q: string) =>
  queryOptions({
    queryKey: ["manual", "search", q],
    queryFn: () =>
      api<EntrySummary[]>("GET", `/api/manual/search${queryString({ q })}`),
    ...stable,
    enabled: q.trim() !== "",
  });

/** Types in the order the categories page shows them. */
export const TYPE_ORDER = [
  "rule",
  "spell",
  "class",
  "species",
  "background",
  "feat",
  "equipment",
  "condition",
  "term",
] as const;
export type ManualType = (typeof TYPE_ORDER)[number];

export const isManualType = (value: string): value is ManualType =>
  (TYPE_ORDER as readonly string[]).includes(value);
