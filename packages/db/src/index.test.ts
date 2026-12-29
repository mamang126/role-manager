import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase, type SettingsRepository } from "./index";

let directory: string;
let settings: SettingsRepository | undefined;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "role-manager-db-"));
});

afterEach(async () => {
  await settings?.close();
  settings = undefined;
  await rm(directory, { recursive: true, force: true });
});

describe("openDatabase", () => {
  test("creates a temporary database, migrates it and stores a setting", async () => {
    settings = openDatabase(join(directory, "test.db"));

    await settings.set("instance.name", {
      title: "Mesa del jueves",
      players: 4,
    });

    expect(await settings.get("instance.name")).toEqual({
      title: "Mesa del jueves",
      players: 4,
    });
  });

  test("returns undefined for a key that was never set", async () => {
    settings = openDatabase(join(directory, "test.db"));

    expect(await settings.get("missing")).toBeUndefined();
  });

  test("replaces the value when a key is set again", async () => {
    settings = openDatabase(join(directory, "test.db"));

    await settings.set("theme", "light");
    await settings.set("theme", "dark");

    expect(await settings.get("theme")).toBe("dark");
  });

  test("keeps data after reopening the same file and reapplying migrations", async () => {
    const path = join(directory, "test.db");
    settings = openDatabase(path);
    await settings.set("registration.open", true);
    await settings.close();

    settings = openDatabase(path);

    expect(await settings.get("registration.open")).toBe(true);
  });

  test("rejects a value that is not JSON-serializable", async () => {
    settings = openDatabase(join(directory, "test.db"));

    await expect(settings.set("bad", undefined as never)).rejects.toThrow();
  });
});
