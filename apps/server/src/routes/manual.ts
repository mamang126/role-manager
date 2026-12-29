import type { ManualSearchRepository } from "@role-manager/db";
import {
  loadGuide,
  summarize,
  type Catalog,
  type EntrySummary,
} from "@role-manager/system-dnd5e/content";
import { Hono } from "hono";
import { z } from "zod";
import type { Auth } from "../auth";
import { requireUser, type Env } from "../http";
import { syncManualIndex } from "../manual-index";
import type { UsersRepository } from "@role-manager/db";

export interface ManualDeps {
  auth: Auth;
  users: UsersRepository;
  catalog: Catalog;
  search: ManualSearchRepository;
}

const idParam = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const filters = z.object({
  type: idParam.optional(),
  class: idParam.optional(),
  category: idParam.optional(),
  level: z.coerce.number().int().min(0).max(9).optional(),
});
const searchQuery = filters.extend({
  q: z.string().max(200).default(""),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

/**
 * `/api/manual`: the rules of the game system, read-only. The content is public by licence but
 * the instance is for its invited users, so a session is required like everywhere else.
 * Nothing here is hidden from any audience: it is the same book for everyone.
 */
export function manualRoutes(deps: ManualDeps) {
  const app = new Hono<Env>();
  const { catalog } = deps;
  const guide = loadGuide(catalog);
  const summaries = catalog.entries.map(summarize);
  // Index at start; a request waits for it, so a search never sees a half-built index.
  const ready = syncManualIndex(catalog, deps.search);
  ready.catch(() => undefined);
  const byKey = new Map(summaries.map((s) => [`${s.type}/${s.id}`, s]));

  app.use("*", requireUser(deps.auth, deps.users));

  const matches = (s: EntrySummary, f: z.infer<typeof filters>) =>
    (f.type === undefined || s.type === f.type) &&
    (f.class === undefined || s.classes?.includes(f.class) === true) &&
    (f.category === undefined || s.category === f.category) &&
    (f.level === undefined || s.level === f.level);

  // «Tu primera partida»: written by the project; its links were checked against the catalog.
  app.get("/guide", (c) => c.json(guide));

  // Spanish names of the IDs that entries store (abilities, skills, schools…).
  app.get("/vocabulary", (c) => c.json(catalog.vocabulary));

  // Categories of the book: how many entries of each type, and the rules chapters.
  app.get("/categories", (c) => {
    const types = new Map<string, number>();
    const chapters = new Map<string, number>();
    for (const s of summaries) {
      types.set(s.type, (types.get(s.type) ?? 0) + 1);
      if (s.type === "rule" && s.category) {
        chapters.set(s.category, (chapters.get(s.category) ?? 0) + 1);
      }
    }
    return c.json({
      types: [...types].map(([type, count]) => ({ type, count })),
      ruleCategories: [...chapters].map(([id, count]) => ({ id, count })),
    });
  });

  // Lists, in the order of the book, without the text.
  app.get("/entries", (c) => {
    const parsed = filters.safeParse(c.req.query());
    if (!parsed.success) return c.json({ error: "invalid_query" }, 400);
    return c.json(summaries.filter((s) => matches(s, parsed.data)));
  });

  app.get("/entries/:type/:id", (c) => {
    const entry = catalog.get(c.req.param("type"), c.req.param("id"));
    return entry ? c.json(entry) : c.json({ error: "not_found" }, 404);
  });

  app.get("/search", async (c) => {
    const parsed = searchQuery.safeParse(c.req.query());
    if (!parsed.success) return c.json({ error: "invalid_query" }, 400);
    const { q, limit, ...f } = parsed.data;
    await ready;
    const hits = await deps.search.search(q, {
      types: f.type ? [f.type] : undefined,
      classId: f.class,
      level: f.level,
      // `category` is not in the index: ask for more and cut afterwards.
      limit: f.category ? 100 : limit,
    });
    const results = hits
      .map((h) => byKey.get(`${h.type}/${h.id}`))
      .filter((s): s is EntrySummary => s !== undefined && matches(s, f))
      .slice(0, limit);
    return c.json(results);
  });

  return app;
}
