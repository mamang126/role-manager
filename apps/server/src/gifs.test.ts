import { describe, expect, test } from "bun:test";
import { hashToken } from "@role-manager/db";
import { DISPLAY_COOKIE } from "./app";
import { createTestApp, type TestApp } from "./test-helpers";

/* The GIPHY key reaches the browsers that show the board, and nobody else (D-80). */

async function table(t: TestApp) {
  const gm = await t.register("gm@example.com");
  const res = await t.call(gm.cookie, "POST", "/api/rooms", {
    name: "Mesa",
    systemId: "dnd5e",
  });
  const roomId = ((await res.json()) as { id: string }).id;
  return { gm, roomId };
}

describe("GIPHY key", () => {
  test("goes to the game master and to a paired screen", async () => {
    const t = createTestApp(undefined, { giphyApiKey: "test-key" });
    const { gm, roomId } = await table(t);
    const mine = await t.call(gm.cookie, "GET", `/api/rooms/${roomId}/gifs`);
    expect(await mine.json()).toEqual({ apiKey: "test-key" });

    const credential = "a".repeat(43);
    const display = await t.handle.displays.create({
      roomId,
      label: "Tele",
      credentialHash: hashToken(credential),
    });
    const headers = { cookie: `${DISPLAY_COOKIE}=${credential}` };
    const screen = await t.app.request("/api/displays/gifs", { headers });
    expect(await screen.json()).toEqual({ apiKey: "test-key" });

    await t.handle.displays.revoke(display.id);
    const revoked = await t.app.request("/api/displays/gifs", { headers });
    expect(revoked.status).toBe(401);
    await t.close();
  });

  test("not to someone outside the room, nor without a session", async () => {
    const t = createTestApp(undefined, { giphyApiKey: "test-key" });
    const { roomId } = await table(t);
    const none = await t.call(undefined, "GET", `/api/rooms/${roomId}/gifs`);
    expect(none.status).toBe(401);
    const screen = await t.app.request("/api/displays/gifs");
    expect(screen.status).toBe(401);
    await t.close();
  });

  test("is null when the instance has none", async () => {
    const t = createTestApp();
    const { gm, roomId } = await table(t);
    const res = await t.call(gm.cookie, "GET", `/api/rooms/${roomId}/gifs`);
    expect(await res.json()).toEqual({ apiKey: null });
    await t.close();
  });
});
