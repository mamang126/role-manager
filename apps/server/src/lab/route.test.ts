import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { openDatabaseHandle, type SettingsRepository } from "@role-manager/db";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../app";
import { createAuth } from "../auth";

let tmp: string;
let settings: SettingsRepository;
let handle: ReturnType<typeof openDatabaseHandle>;
let auth: ReturnType<typeof createAuth>;
const base = {
  publicUrl: "http://localhost:5173",
  betterAuthSecret: "x".repeat(32),
};

beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), "rm-lab-"));
  writeFileSync(join(tmp, "index.html"), "<html>spa</html>");
  handle = openDatabaseHandle(":memory:");
  settings = handle.settings;
  auth = createAuth(base, handle.auth, handle.users);
});

afterAll(async () => {
  await settings.close();
  rmSync(tmp, { recursive: true, force: true });
});

describe("/ws/lab", () => {
  test("is not mounted when the lab is disabled (falls through to the SPA)", async () => {
    const app = createApp({
      ...handle,
      auth,
      config: { ...base, webDistDir: tmp, labEnabled: false },
    });
    const res = await app.request("/ws/lab", {
      headers: {
        origin: "http://192.168.1.20:5173",
        host: "192.168.1.20:5173",
      },
    });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("<html>spa</html>");
  });

  test("rejects a foreign origin before upgrading", async () => {
    const app = createApp({
      ...handle,
      auth,
      config: { ...base, webDistDir: tmp, labEnabled: true },
    });
    const res = await app.request("/ws/lab", {
      headers: { origin: "http://evil.example", host: "192.168.1.20:5173" },
    });
    expect(res.status).toBe(403);
  });

  test("/ws/public accepts the page's own LAN host (D-29), /ws keeps the strict origin", async () => {
    const app = createApp({
      ...handle,
      auth,
      config: { ...base, webDistDir: tmp, labEnabled: true },
    });
    const lanHeaders = {
      origin: "http://192.168.1.20:5173",
      host: "192.168.1.20:5173",
    };
    const pageSocket = await app.request("/ws/public", { headers: lanHeaders });
    expect(pageSocket.status).not.toBe(403);
    const sessionSocket = await app.request("/ws", { headers: lanHeaders });
    expect(sessionSocket.status).toBe(403);
  });
});
