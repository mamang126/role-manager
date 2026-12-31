import { Database } from "bun:sqlite";
import { afterAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabaseHandle } from "@role-manager/db";

/**
 * F4-17: an installation made before phase 4 must upgrade to the current code without
 * losing data. The old schema is built from the real migration files, applied up to a cut
 * point, and recorded in `__drizzle_migrations` exactly as Drizzle's migrator does. Then the
 * database is opened with `openDatabaseHandle`, the same function the server runs at startup.
 */

const drizzleFolder = join(import.meta.dir, "../../../packages/db/drizzle");

interface JournalEntry {
  idx: number;
  tag: string;
  when: number;
}

const journal: { entries: JournalEntry[] } = JSON.parse(
  readFileSync(join(drizzleFolder, "meta/_journal.json"), "utf8"),
);

function tagIndex(prefix: string): number {
  const entry = journal.entries.find((candidate) =>
    candidate.tag.startsWith(prefix),
  );
  if (!entry) throw new Error(`Migration ${prefix} not found in the journal`);
  return entry.idx;
}

// 0009 is the first migration that creates board tables (scene, token, drawing, asset,
// display). Everything before it is what a phase 0-3 installation has.
const FIRST_BOARD_MIGRATION = tagIndex("0009_");
const LAST_PRE_PHASE_4 = FIRST_BOARD_MIGRATION - 1;

const tempRoot = mkdtempSync(join(tmpdir(), "rm-upgrade-"));
afterAll(() => {
  try {
    rmSync(tempRoot, { recursive: true, force: true, maxRetries: 5 });
  } catch {
    // On Windows a WAL file can stay locked until the process exits; the OS temp dir is fine.
  }
});

let counter = 0;
function tempDbPath(): string {
  counter += 1;
  return join(tempRoot, `old-${counter}.sqlite`);
}

/** Applies journal entries 0..lastIdx to a fresh database, like an older release would have. */
function createOldInstallation(path: string, lastIdx: number): Database {
  const raw = new Database(path, { create: true });
  raw.exec("PRAGMA journal_mode = WAL;");
  raw.exec("PRAGMA foreign_keys = ON;");
  raw.exec(
    'CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)',
  );
  for (const entry of journal.entries.filter(
    (candidate) => candidate.idx <= lastIdx,
  )) {
    const sql = readFileSync(join(drizzleFolder, `${entry.tag}.sql`), "utf8");
    raw.transaction(() => {
      for (const statement of sql.split("--> statement-breakpoint"))
        raw.exec(statement);
      raw
        .query(
          'INSERT INTO "__drizzle_migrations" ("hash", "created_at") VALUES (?, ?)',
        )
        .run(createHash("sha256").update(sql).digest("hex"), entry.when);
    })();
  }
  return raw;
}

const NOW = 1_700_000_000_000;

/** Representative rows that the phase 0-3 schema accepts (all tables that exist at 0008). */
function seedPhase3Data(raw: Database): void {
  const insertUser = raw.query(
    "INSERT INTO user (id, name, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
  );
  insertUser.run("u-gm", "Game Master", "gm@example.test", NOW, NOW);
  insertUser.run("u-pl", "Player", "player@example.test", NOW + 1, NOW + 1);
  raw
    .query(
      "INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .run("a-gm", "u-gm", "credential", "u-gm", "hash-not-real", NOW, NOW);
  raw
    .query(
      "INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run("s-1", NOW + 100000, "tok-1", NOW, NOW, "u-gm");
  raw
    .query(
      "INSERT INTO instance_setting (key, value, updated_at) VALUES (?, ?, ?)",
    )
    .run("registration_open", "true", NOW);

  const insertRoom = raw.query(
    "INSERT INTO room (id, name, description, system_id, system_version, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  );
  insertRoom.run(
    "r-1",
    "Mesa de los viernes",
    "Primera sala",
    "dnd5e",
    "5.2.1",
    "u-gm",
    NOW,
    NOW,
  );
  // A room that has never had a scene (the case for every pre-phase-4 room).
  insertRoom.run("r-2", "Sala vacia", "", "dnd5e", "5.2.1", "u-gm", NOW, NOW);
  const insertMember = raw.query(
    "INSERT INTO room_member (room_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)",
  );
  insertMember.run("r-1", "u-gm", "gm", NOW);
  insertMember.run("r-1", "u-pl", "player", NOW);
  insertMember.run("r-2", "u-gm", "gm", NOW);
  raw
    .query(
      "INSERT INTO invitation (id, room_id, token_hash, created_by, expires_at, max_uses, uses, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run("i-1", "r-1", "invhash", "u-gm", NOW + 100000, 5, 1, NOW);
  raw
    .query(
      "INSERT INTO password_reset (id, user_id, token_hash, created_by, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run("pr-1", "u-pl", "reset-hash", "u-gm", NOW + 100000, NOW);
  raw
    .query(
      "INSERT INTO character (id, owner_id, room_id, system_id, schema_version, status, data, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run(
      "c-1",
      "u-pl",
      "r-1",
      "dnd5e",
      1,
      "ready",
      '{"name":"Aria"}',
      3,
      NOW,
      NOW,
    );
  raw
    .query(
      "INSERT INTO character_change (character_id, user_id, kind, previous_data, revision, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run("c-1", "u-pl", "edit", '{"name":"Ari"}', 2, NOW);
  raw
    .query(
      "INSERT INTO roll (id, room_id, user_id, character_id, hidden, request_id, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run("ro-1", "r-1", "u-pl", "c-1", 1, "req-1", '{"total":17}', NOW);
}

/** Board rows, valid from migration 0009 on (the schema at the cut has no view_* or shown). */
function seedBoardData(raw: Database): void {
  raw
    .query(
      "INSERT INTO asset (id, room_id, mime_type, width, height, size_bytes, path, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run(
      "as-1",
      "r-1",
      "image/png",
      100,
      80,
      2048,
      "r-1/as-1.png",
      "u-gm",
      NOW,
    );
  const insertScene = raw.query(
    "INSERT INTO scene (id, room_id, name, position, map_asset_id, grid_size, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  insertScene.run("sc-1", "r-1", "Taberna", 0, "as-1", 2.5, 4, NOW, NOW);
  insertScene.run("sc-2", "r-1", "Mazmorra", 1, null, 1, 1, NOW, NOW);
  raw
    .query(
      "INSERT INTO token (id, scene_id, x, y, width, height, name, color, hidden, character_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run("t-1", "sc-1", 3, 4, 1, 1, "Aria", "#ff0000", 0, "c-1", NOW, NOW);
  raw
    .query(
      "INSERT INTO drawing (id, scene_id, kind, data, color, thickness, hidden, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run("d-1", "sc-1", "line", "[0,0,1,1]", "#000000", 2, 1, NOW);
  raw
    .query(
      "INSERT INTO display (id, room_id, label, credential_hash, created_at) VALUES (?, ?, ?, ?, ?)",
    )
    .run("dp-1", "r-1", "TV", "cred-hash", NOW);
}

const DATA_TABLES = [
  "user",
  "account",
  "session",
  "instance_setting",
  "room",
  "room_member",
  "invitation",
  "password_reset",
  "character",
  "character_change",
  "roll",
];
const BOARD_TABLES = ["asset", "scene", "token", "drawing", "display"];

function count(raw: Database, table: string): number {
  return (
    raw.query(`SELECT count(*) AS n FROM "${table}"`).get() as { n: number }
  ).n;
}

function counts(raw: Database, tables: string[]): Record<string, number> {
  return Object.fromEntries(tables.map((table) => [table, count(raw, table)]));
}

function tableExists(raw: Database, table: string): boolean {
  return (
    raw
      .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(table) !== null
  );
}

function migrationCount(raw: Database): number {
  return count(raw, "__drizzle_migrations");
}

/** Everything that must still be true once the database is on the current schema. */
function expectHealthy(raw: Database): void {
  expect(raw.query("PRAGMA integrity_check").all()).toEqual([
    { integrity_check: "ok" },
  ]);
  expect(raw.query("PRAGMA foreign_key_check").all()).toEqual([]);
  expect(migrationCount(raw)).toBe(journal.entries.length);
}

function upgradeAndInspect(path: string): Database {
  // The same function the server calls at startup. It must not throw.
  expect(() => openDatabaseHandle(path)).not.toThrow();
  return new Database(path, { readonly: true });
}

describe("upgrade from an installation made before phase 4", () => {
  test("the cut point is the migration just before the first board tables", () => {
    expect(journal.entries[FIRST_BOARD_MIGRATION]?.tag).toContain("0009_");
    expect(LAST_PRE_PHASE_4).toBe(8);
    const sql = readFileSync(
      join(drizzleFolder, `${journal.entries[FIRST_BOARD_MIGRATION]?.tag}.sql`),
      "utf8",
    );
    expect(sql).toContain("CREATE TABLE `scene`");
  });

  test("keeps all rows, creates the board tables empty and survives a second run", () => {
    const path = tempDbPath();
    const old = createOldInstallation(path, LAST_PRE_PHASE_4);
    for (const table of BOARD_TABLES)
      expect(tableExists(old, table)).toBe(false);
    seedPhase3Data(old);
    const before = counts(old, DATA_TABLES);
    const characterBefore = old
      .query("SELECT * FROM character WHERE id = 'c-1'")
      .get();
    const rollBefore = old.query("SELECT * FROM roll WHERE id = 'ro-1'").get();
    const roomBefore = old.query("SELECT * FROM room WHERE id = 'r-1'").get();
    const membershipBefore = old
      .query("SELECT * FROM room_member ORDER BY room_id, user_id")
      .all();
    expect(migrationCount(old)).toBe(LAST_PRE_PHASE_4 + 1);
    old.close();

    const upgraded = upgradeAndInspect(path);
    expectHealthy(upgraded);
    expect(counts(upgraded, DATA_TABLES)).toEqual(before);
    expect(
      upgraded.query("SELECT * FROM character WHERE id = 'c-1'").get(),
    ).toEqual(characterBefore as never);
    expect(
      upgraded.query("SELECT * FROM roll WHERE id = 'ro-1'").get(),
    ).toEqual(rollBefore as never);
    expect(upgraded.query("SELECT * FROM room WHERE id = 'r-1'").get()).toEqual(
      roomBefore as never,
    );
    expect(
      upgraded
        .query("SELECT * FROM room_member ORDER BY room_id, user_id")
        .all(),
    ).toEqual(membershipBefore as never);
    expect(
      upgraded.query("SELECT role, active FROM user ORDER BY created_at").all(),
    ).toEqual([
      { role: "admin", active: 1 },
      { role: "user", active: 1 },
    ]);
    for (const table of [...BOARD_TABLES, "display_pairing"]) {
      expect(tableExists(upgraded, table)).toBe(true);
      expect(count(upgraded, table)).toBe(0);
    }
    upgraded.close();

    // Reverse safety: a second startup is a no-op.
    const stateBefore = {
      data: counts(new Database(path, { readonly: true }), DATA_TABLES),
    };
    const again = upgradeAndInspect(path);
    expectHealthy(again);
    expect(counts(again, DATA_TABLES)).toEqual(stateBefore.data);
    again.close();
  });

  test("the upgraded database accepts the new board rows through the current repositories' schema", () => {
    const path = tempDbPath();
    const old = createOldInstallation(path, LAST_PRE_PHASE_4);
    seedPhase3Data(old);
    old.close();
    const upgraded = upgradeAndInspect(path);
    upgraded.close();
    const writable = new Database(path);
    writable.exec("PRAGMA foreign_keys = ON;");
    writable
      .query(
        "INSERT INTO scene (id, room_id, name, position, grid_size, revision, created_at, updated_at) VALUES ('sc-new', 'r-1', 'Nueva', 0, 1, 1, ?, ?)",
      )
      .run(NOW, NOW);
    const scene = writable
      .query("SELECT shown, view_x FROM scene WHERE id = 'sc-new'")
      .get();
    expect(scene).toEqual({ shown: 0, view_x: null });
    expect(writable.query("PRAGMA foreign_key_check").all()).toEqual([]);
    writable.close();
  });

  // The ALTER TABLE paths: 0010 adds `shown` (NOT NULL DEFAULT) and 0012 adds view_* to a
  // scene table that already has rows. Cut at 0009 (scene exists, all later ALTERs pending)
  // and at 0011 (only 0012 pending).
  for (const prefix of ["0009_", "0011_"]) {
    test(`adds columns to scene rows that already exist (installation at ${prefix.slice(0, 4)})`, () => {
      const path = tempDbPath();
      const old = createOldInstallation(path, tagIndex(prefix));
      seedPhase3Data(old);
      seedBoardData(old);
      const columnsBefore = (
        old.query("PRAGMA table_info(scene)").all() as { name: string }[]
      ).map((column) => column.name);
      expect(columnsBefore).not.toContain("view_x");
      const sceneBefore = old
        .query("SELECT * FROM scene ORDER BY id")
        .all() as Record<string, unknown>[];
      const before = counts(old, [...DATA_TABLES, ...BOARD_TABLES]);
      old.close();

      const upgraded = upgradeAndInspect(path);
      expectHealthy(upgraded);
      expect(counts(upgraded, [...DATA_TABLES, ...BOARD_TABLES])).toEqual(
        before,
      );
      const scenes = upgraded
        .query("SELECT * FROM scene ORDER BY id")
        .all() as Record<string, unknown>[];
      expect(scenes).toHaveLength(2);
      for (const [index, scene] of scenes.entries()) {
        // Old values untouched.
        for (const [key, value] of Object.entries(
          sceneBefore[index] as Record<string, unknown>,
        )) {
          expect(scene[key]).toEqual(value);
        }
        // New columns: view_* are NULL, shown defaults to false.
        expect(scene.view_x).toBeNull();
        expect(scene.view_y).toBeNull();
        expect(scene.view_width).toBeNull();
        expect(scene.view_height).toBeNull();
        expect(scene.shown).toBe(0);
      }
      expect(upgraded.query("SELECT id, scene_id FROM token").all()).toEqual([
        { id: "t-1", scene_id: "sc-1" },
      ]);
      expect(tableExists(upgraded, "display_pairing")).toBe(true);
      expect(count(upgraded, "display_pairing")).toBe(0);
      upgraded.close();

      const again = upgradeAndInspect(path);
      expectHealthy(again);
      expect(count(again, "scene")).toBe(2);
      again.close();
    });
  }

  test("a database from before roles gets its earliest user promoted to administrator", () => {
    const path = tempDbPath();
    const old = createOldInstallation(path, tagIndex("0002_"));
    const insertUser = old.query(
      "INSERT INTO user (id, name, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    );
    insertUser.run("u-late", "Late", "late@example.test", NOW + 10, NOW + 10);
    insertUser.run("u-early", "Early", "early@example.test", NOW, NOW);
    expect(
      (old.query("PRAGMA table_info(user)").all() as { name: string }[]).map(
        (c) => c.name,
      ),
    ).not.toContain("role");
    old.close();

    const upgraded = upgradeAndInspect(path);
    expectHealthy(upgraded);
    expect(
      upgraded.query("SELECT id, role FROM user ORDER BY id").all(),
    ).toEqual([
      { id: "u-early", role: "admin" },
      { id: "u-late", role: "user" },
    ]);
    upgraded.close();
  });
});
