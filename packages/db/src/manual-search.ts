import type { Database } from "bun:sqlite";

/*
 * Full-text search of the manual. FTS5 exists only in SQLite, so everything that depends on it
 * lives in this file (docs/arquitectura.md): PostgreSQL will bring its own adapter. The index is
 * a copy of the bundled content, not user data, and is rebuilt when the content changes.
 */

export interface ManualDocument {
  type: string;
  id: string;
  title: string;
  body: string;
  /** Spell level, for the filter. */
  level?: number;
  /** Class IDs, for the filter. */
  classes?: readonly string[];
}

export interface ManualHit {
  type: string;
  id: string;
}

export interface ManualSearchFilters {
  types?: readonly string[];
  classId?: string;
  level?: number;
  /** At most this many hits. Defaults to 30. */
  limit?: number;
}

export interface ManualSearchRepository {
  /**
   * Makes the index match `documents`. Does nothing if `version` is the one already indexed.
   * Returns whether the index was rebuilt.
   */
  sync(version: string, documents: readonly ManualDocument[]): Promise<boolean>;
  /** Hits ranked by relevance, titles first. Ignores accents and case and matches prefixes. */
  search(query: string, filters?: ManualSearchFilters): Promise<ManualHit[]>;
}

const MAX_TERMS = 8;

/**
 * Turns what the user typed into an FTS5 query. Only letters and digits survive, each word is
 * quoted and made a prefix, so operators and punctuation («"», «*», «-», «NEAR», «:») are
 * plain text and can never be a syntax error. Returns `undefined` if nothing is searchable.
 */
export function toMatchQuery(input: string): string | undefined {
  const words = input.match(/[\p{L}\p{N}]+/gu)?.slice(0, MAX_TERMS);
  if (!words || words.length === 0) return undefined;
  return words.map((word) => `"${word}"*`).join(" ");
}

export function createManualSearchRepository(
  client: Database,
): ManualSearchRepository {
  // `remove_diacritics 2` folds «visión» and «vision» (and «ñ» to «n») at index and query time.
  client.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS manual_fts USING fts5(
      title, body, type UNINDEXED, id UNINDEXED, level UNINDEXED, classes UNINDEXED,
      tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3'
    );
    CREATE TABLE IF NOT EXISTS manual_index_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      version TEXT NOT NULL
    );
  `);

  const currentVersion = client.query<{ version: string }, []>(
    "SELECT version FROM manual_index_state WHERE id = 1",
  );
  const insert = client.prepare(
    "INSERT INTO manual_fts (title, body, type, id, level, classes) VALUES (?, ?, ?, ?, ?, ?)",
  );
  const rebuild = client.transaction(
    (version: string, documents: readonly ManualDocument[]) => {
      client.exec("DELETE FROM manual_fts");
      for (const doc of documents) {
        insert.run(
          doc.title,
          doc.body,
          doc.type,
          doc.id,
          doc.level ?? null,
          // «,bard,wizard,» lets the filter look for «,bard,» without matching a longer ID.
          doc.classes ? `,${doc.classes.join(",")},` : null,
        );
      }
      client
        .query(
          "INSERT INTO manual_index_state (id, version) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET version = excluded.version",
        )
        .run(version);
    },
  );

  return {
    async sync(version, documents) {
      if (currentVersion.get()?.version === version) return false;
      rebuild(version, documents);
      return true;
    },

    async search(query, filters = {}) {
      const match = toMatchQuery(query);
      if (match === undefined) return [];
      const where = ["manual_fts MATCH ?"];
      const params: (string | number)[] = [match];
      if (filters.types && filters.types.length > 0) {
        where.push(`type IN (${filters.types.map(() => "?").join(", ")})`);
        params.push(...filters.types);
      }
      if (filters.level !== undefined) {
        where.push("level = ?");
        params.push(filters.level);
      }
      if (filters.classId !== undefined) {
        where.push("instr(classes, ?) > 0");
        params.push(`,${filters.classId},`);
      }
      params.push(Math.min(Math.max(filters.limit ?? 30, 1), 100));
      return client
        .query<ManualHit, (string | number)[]>(
          `SELECT type, id FROM manual_fts WHERE ${where.join(" AND ")}
           ORDER BY bm25(manual_fts, 10.0, 1.0, 0.0, 0.0, 0.0, 0.0) LIMIT ?`,
        )
        .all(...params);
    },
  };
}
