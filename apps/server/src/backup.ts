import { Database } from "bun:sqlite";
import {
  cpSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { z } from "zod";
import { dataDirFor } from "./config";

/**
 * Backups of a running instance. The database is copied with `VACUUM INTO`, which reads a
 * consistent snapshot through SQLite itself (WAL included) while the server keeps writing.
 * Copying the `.db` file by hand would lose the pages still sitting in the `-wal` file.
 *
 * A backup is a folder: `role-manager.db`, `assets/` (uploaded images) and `manifest.json`.
 * The messages are in Spanish because they are read by the person who runs the commands.
 */

export const BACKUP_DB_FILE = "role-manager.db";
export const BACKUP_ASSETS_DIR = "assets";
export const BACKUP_MANIFEST = "manifest.json";

const manifestSchema = z.object({
  version: z.literal(1),
  createdAt: z.string(),
  /** Rows per table, counted in the backup copy itself. */
  tables: z.record(z.string(), z.number().int().min(0)),
  assetFiles: z.number().int().min(0),
});
type Manifest = z.infer<typeof manifestSchema>;

export interface BackupResult {
  dir: string;
  tables: Record<string, number>;
  assetFiles: number;
  /** Files the database lists but that were not in `assets/` at copy time. */
  missingAssets: string[];
}

export interface RestoreResult {
  tables: Record<string, number>;
  assetFiles: number;
  /** Where the previous data was moved when `force` replaced it. */
  movedAside: string[];
}

function assertRealDatabase(databasePath: string): void {
  if (
    databasePath === ":memory:" ||
    databasePath.startsWith("file:") ||
    databasePath.trim() === ""
  ) {
    throw new Error("DATABASE_PATH debe ser la ruta de un fichero real.");
  }
}

function isNonEmptyDir(path: string): boolean {
  return existsSync(path) && readdirSync(path).length > 0;
}

function countFiles(dir: string): number {
  if (!existsSync(dir)) return 0;
  let n = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    n += entry.isDirectory() ? countFiles(join(dir, entry.name)) : 1;
  }
  return n;
}

/** `PRAGMA integrity_check` plus a row count per table. Throws if the file is not sound. */
export function inspectDatabase(path: string): {
  tables: Record<string, number>;
  assetPaths: string[];
} {
  const db = new Database(path, { readonly: true });
  try {
    const check = db.query("PRAGMA integrity_check").all() as {
      integrity_check: string;
    }[];
    if (check.length !== 1 || check[0]!.integrity_check !== "ok") {
      throw new Error(
        `La base de datos está dañada: ${check.map((r) => r.integrity_check).join("; ")}`,
      );
    }
    const names = (
      db
        .query(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
        )
        .all() as { name: string }[]
    ).map((r) => r.name);
    const tables: Record<string, number> = {};
    for (const name of names) {
      const row = db
        .query(`SELECT count(*) AS n FROM "${name.replaceAll('"', '""')}"`)
        .get() as { n: number };
      tables[name] = row.n;
    }
    const assetPaths = names.includes("asset")
      ? (db.query("SELECT path FROM asset").all() as { path: string }[]).map(
          (r) => r.path,
        )
      : [];
    return { tables, assetPaths };
  } finally {
    db.close();
  }
}

/** Takes a backup into `outDir` (which must not exist or must be empty). Safe with the server running. */
export function createBackup(options: {
  databasePath: string;
  outDir: string;
}): BackupResult {
  assertRealDatabase(options.databasePath);
  const databasePath = resolve(options.databasePath);
  const outDir = resolve(options.outDir);
  if (!existsSync(databasePath)) {
    throw new Error(`No existe la base de datos: ${databasePath}`);
  }
  if (isNonEmptyDir(outDir)) {
    throw new Error(
      `La carpeta de destino ya tiene contenido y no se sobrescribe: ${outDir}`,
    );
  }
  mkdirSync(outDir, { recursive: true });

  const backupDb = join(outDir, BACKUP_DB_FILE);
  const live = new Database(databasePath, { readwrite: true });
  try {
    live.exec("PRAGMA busy_timeout = 10000;");
    live.query("VACUUM INTO ?").run(backupDb);
  } finally {
    live.close();
  }

  // Assets after the snapshot: every file the snapshot lists is already on disk.
  const sourceAssets = join(dataDirFor(databasePath), BACKUP_ASSETS_DIR);
  const targetAssets = join(outDir, BACKUP_ASSETS_DIR);
  if (existsSync(sourceAssets)) {
    cpSync(sourceAssets, targetAssets, { recursive: true });
  } else {
    mkdirSync(targetAssets, { recursive: true });
  }

  const { tables, assetPaths } = inspectDatabase(backupDb);
  const missingAssets = assetPaths.filter((p) => !existsSync(join(outDir, p)));
  const assetFiles = countFiles(targetAssets);
  const manifest: Manifest = {
    version: 1,
    createdAt: new Date().toISOString(),
    tables,
    assetFiles,
  };
  writeFileSync(
    join(outDir, BACKUP_MANIFEST),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  return { dir: outDir, tables, assetFiles, missingAssets };
}

function readManifest(from: string): Manifest {
  const manifestPath = join(from, BACKUP_MANIFEST);
  const incomplete = (what: string) =>
    new Error(`La copia está incompleta (${what}): ${from}`);
  if (!existsSync(from)) throw new Error(`No existe la carpeta: ${from}`);
  if (!existsSync(manifestPath)) throw incomplete(`falta ${BACKUP_MANIFEST}`);
  if (!existsSync(join(from, BACKUP_DB_FILE))) {
    throw incomplete(`falta ${BACKUP_DB_FILE}`);
  }
  if (!existsSync(join(from, BACKUP_ASSETS_DIR))) {
    throw incomplete(`falta la carpeta ${BACKUP_ASSETS_DIR}`);
  }
  try {
    return manifestSchema.parse(JSON.parse(readFileSync(manifestPath, "utf8")));
  } catch {
    throw incomplete(`${BACKUP_MANIFEST} no es válido`);
  }
}

function sameCounts(
  a: Record<string, number>,
  b: Record<string, number>,
): string | undefined {
  for (const name of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (a[name] !== b[name]) {
      return `${name}: ${a[name] ?? "falta"} frente a ${b[name] ?? "falta"}`;
    }
  }
  return undefined;
}

/**
 * Puts a backup in place of the data at `databasePath`. The server must be stopped.
 * Without `force` it refuses to touch an existing database or a non-empty `assets/`;
 * with it, the old data is moved aside (never deleted).
 */
export function restoreBackup(options: {
  from: string;
  databasePath: string;
  force?: boolean;
}): RestoreResult {
  assertRealDatabase(options.databasePath);
  const from = resolve(options.from);
  const databasePath = resolve(options.databasePath);
  const manifest = readManifest(from);

  // Check the backup before touching anything.
  const source = inspectDatabase(join(from, BACKUP_DB_FILE));
  const different = sameCounts(source.tables, manifest.tables);
  if (different) {
    throw new Error(`La copia no coincide con su manifest (${different}).`);
  }
  const missing = source.assetPaths.filter((p) => !existsSync(join(from, p)));
  const dataDir = dataDirFor(databasePath);
  const targetAssets = join(dataDir, BACKUP_ASSETS_DIR);
  const dbFiles = [databasePath, `${databasePath}-wal`, `${databasePath}-shm`];
  const existing = dbFiles.filter((p) => existsSync(p));
  const assetsInUse = isNonEmptyDir(targetAssets);
  if ((existing.length > 0 || assetsInUse) && !options.force) {
    throw new Error(
      "Ya hay datos en el destino y no se sobrescriben. Si de verdad quieres reemplazarlos, añade --force (los datos actuales se guardan aparte).",
    );
  }

  const movedAside: string[] = [];
  const stamp = new Date().toISOString().replaceAll(/[-:.]/g, "").slice(0, 15);
  for (const path of [...existing, ...(assetsInUse ? [targetAssets] : [])]) {
    const aside = `${path}.antes-de-restaurar-${stamp}`;
    renameSync(path, aside);
    movedAside.push(aside);
  }

  mkdirSync(dirname(databasePath), { recursive: true });
  copyFileSync(join(from, BACKUP_DB_FILE), databasePath);
  cpSync(join(from, BACKUP_ASSETS_DIR), targetAssets, { recursive: true });

  // Verify what is now in place.
  const restored = inspectDatabase(databasePath);
  const mismatch = sameCounts(restored.tables, manifest.tables);
  if (mismatch) {
    throw new Error(
      `La base restaurada no coincide con la copia (${mismatch}).`,
    );
  }
  const absent = restored.assetPaths.filter(
    (p) => !existsSync(join(dataDir, p)),
  );
  if (absent.length > 0 && absent.length > missing.length) {
    throw new Error(`Faltan ${absent.length} imágenes tras restaurar.`);
  }
  return {
    tables: restored.tables,
    assetFiles: countFiles(targetAssets),
    movedAside,
  };
}
