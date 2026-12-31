import { afterEach, describe, expect, test } from "bun:test";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabaseHandle } from "@role-manager/db";
import { createBackup, inspectDatabase, restoreBackup } from "./backup";

const folders: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "role-manager-backup-"));
  folders.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of folders.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

/** A data folder (database plus `assets/`) filled through the repositories. */
async function seed(dir: string) {
  const databasePath = join(dir, "role-manager.db");
  const handle = openDatabaseHandle(databasePath);
  const now = new Date();
  const { user } = handle.auth.schema;
  handle.auth.db
    .insert(user)
    .values({
      id: "ana",
      name: "Ana",
      email: "ana@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  const room = await handle.rooms.create({
    name: "Mesa",
    systemId: "dnd5e",
    systemVersion: "5.2.1",
    createdBy: "ana",
  });
  const bytes = new Uint8Array(2048).map((_, i) => (i * 7) % 256);
  mkdirSync(join(dir, "assets"), { recursive: true });
  const path = `assets/${crypto.randomUUID()}.png`;
  writeFileSync(join(dir, path), bytes);
  const asset = await handle.assets.create({
    roomId: room.id,
    mimeType: "image/png",
    width: 10,
    height: 10,
    sizeBytes: bytes.length,
    path,
    uploadedBy: "ana",
  });
  const scene = await handle.scenes.create(room.id, {
    name: "Cripta",
    mapAssetId: asset.id,
  });
  await handle.scenes.addToken(scene.id, 1, {
    x: 1,
    y: 2,
    width: 1,
    height: 1,
    name: "Orco",
    color: "#f00",
  });
  return { databasePath, handle, room, bytes, path };
}

describe("backup and restore", () => {
  test("a backup taken while another process writes restores every committed row", async () => {
    const source = tempDir();
    const { databasePath, handle, room, bytes, path } = await seed(source);

    // Another process, with its own connection, keeps committing rooms.
    const writer = Bun.spawn(
      [
        process.execPath,
        join(import.meta.dir, "backup-writer.fixture.ts"),
        databasePath,
        "ana",
      ],
      { stdout: "pipe", stderr: "inherit" },
    );
    const reader = writer.stdout.getReader();
    const decoder = new TextDecoder();
    let committedBefore = 0;
    let buffered = "";
    while (committedBefore < 25) {
      const { value, done } = await reader.read();
      if (done) break;
      buffered += decoder.decode(value);
      const lines = buffered.split("\n");
      buffered = lines.pop() ?? "";
      for (const line of lines) committedBefore = Number(line);
    }
    expect(committedBefore).toBeGreaterThanOrEqual(25);

    // The first connection also writes while the backup runs.
    await handle.rooms.create({
      name: "Parent write",
      systemId: "dnd5e",
      systemVersion: "5.2.1",
      createdBy: "ana",
    });
    const backupDir = join(tempDir(), "copia");
    const backup = createBackup({ databasePath, outDir: backupDir });
    writer.kill();
    await writer.exited;
    await reader.cancel().catch(() => {});

    // 1 seed room + 1 parent write + at least 25 from the writer.
    expect(backup.tables.room).toBeGreaterThanOrEqual(27);
    expect(backup.missingAssets).toEqual([]);
    expect(
      inspectDatabase(join(backupDir, "role-manager.db")).tables.room,
    ).toBe(backup.tables.room);

    const target = join(tempDir(), "restored");
    const restoredPath = join(target, "role-manager.db");
    const result = restoreBackup({
      from: backupDir,
      databasePath: restoredPath,
    });
    expect(result.tables).toEqual(backup.tables);
    expect(result.tables.user).toBe(1);
    expect(result.tables.asset).toBe(1);
    expect(result.tables.token).toBe(1);
    expect(readFileSync(join(target, path))).toEqual(Buffer.from(bytes));

    // The restored database opens like any other and has the seeded room.
    const reopened = openDatabaseHandle(restoredPath);
    expect((await reopened.rooms.get(room.id))?.name).toBe("Mesa");
    await reopened.settings.close();
    await handle.settings.close();
  });

  test("the backup refuses to write into a folder that already has content", async () => {
    const source = tempDir();
    const { databasePath, handle } = await seed(source);
    const out = tempDir();
    writeFileSync(join(out, "otra-cosa.txt"), "x");
    expect(() => createBackup({ databasePath, outDir: out })).toThrow(
      /no se sobrescribe/,
    );
    expect(readdirSync(out)).toEqual(["otra-cosa.txt"]);
    await handle.settings.close();
  });

  test("restore refuses an incomplete folder and changes nothing", async () => {
    const source = tempDir();
    const { databasePath, handle } = await seed(source);
    const backupDir = join(tempDir(), "copia");
    createBackup({ databasePath, outDir: backupDir });
    await handle.settings.close();

    for (const missing of ["manifest.json", "role-manager.db", "assets"]) {
      const broken = tempDir();
      rmSync(broken, { recursive: true });
      cpSync(backupDir, broken, { recursive: true });
      rmSync(join(broken, missing), { recursive: true });
      const target = join(tempDir(), "role-manager.db");
      expect(() =>
        restoreBackup({ from: broken, databasePath: target }),
      ).toThrow(/incompleta/);
      expect(existsSync(target)).toBe(false);
    }
  });

  test("restore does not overwrite existing data without force, and keeps the old data with it", async () => {
    const source = tempDir();
    const { databasePath, handle } = await seed(source);
    const backupDir = join(tempDir(), "copia");
    createBackup({ databasePath, outDir: backupDir });
    await handle.settings.close();

    const target = tempDir();
    const targetDb = join(target, "role-manager.db");
    writeFileSync(targetDb, "not a real database");
    expect(() =>
      restoreBackup({ from: backupDir, databasePath: targetDb }),
    ).toThrow(/--force/);
    expect(readFileSync(targetDb, "utf8")).toBe("not a real database");

    const result = restoreBackup({
      from: backupDir,
      databasePath: targetDb,
      force: true,
    });
    expect(result.movedAside).toHaveLength(1);
    expect(readFileSync(result.movedAside[0]!, "utf8")).toBe(
      "not a real database",
    );
    expect(result.tables.room).toBe(1);
  });

  test("restore rejects a damaged database in the backup", async () => {
    const source = tempDir();
    const { databasePath, handle } = await seed(source);
    const backupDir = join(tempDir(), "copia");
    createBackup({ databasePath, outDir: backupDir });
    await handle.settings.close();
    writeFileSync(join(backupDir, "role-manager.db"), "garbage");
    const target = join(tempDir(), "role-manager.db");
    expect(() =>
      restoreBackup({ from: backupDir, databasePath: target }),
    ).toThrow();
    expect(existsSync(target)).toBe(false);
  });
});
