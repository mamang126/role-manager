import { afterEach, beforeEach, expect, test } from "bun:test";
import { MAX_REQUEST_BYTES } from "./config";
import { createTestApp, ORIGIN, type TestApp } from "./test-helpers";

/**
 * The request body limit is set on `Bun.serve` (`maxRequestBodySize`, see `index.ts`), so
 * these tests start a real server with the same option on the test app.
 */
let t: TestApp;
let server: ReturnType<typeof Bun.serve>;

beforeEach(() => {
  t = createTestApp();
  server = Bun.serve({
    port: 0,
    fetch: t.app.fetch,
    maxRequestBodySize: MAX_REQUEST_BYTES,
  });
});

afterEach(async () => {
  await server.stop(true);
  await t.close();
});

test("an 11 MB JSON body is refused by the server with 413", async () => {
  const res = await fetch(`${server.url}api/displays/pairing/lookup`, {
    method: "POST",
    headers: { origin: ORIGIN, "content-type": "application/json" },
    body: JSON.stringify({ code: "0".repeat(11 * 1024 * 1024) }),
  });
  expect(res.status).toBe(413);
});

test("an upload within the limit still reaches the app", async () => {
  const { cookie } = await t.register("gm@example.com");
  const created = await t.call(cookie, "POST", "/api/rooms", {
    name: "Mesa",
    systemId: "dnd5e",
  });
  const room = (await created.json()) as { id: string };
  const form = new FormData();
  form.set("kind", "map");
  form.set(
    "file",
    new File([new Uint8Array(9 * 1024 * 1024)], "a.png", { type: "image/png" }),
  );
  const res = await fetch(`${server.url}api/rooms/${room.id}/assets`, {
    method: "POST",
    headers: { origin: ORIGIN, cookie },
    body: form,
  });
  // Not 413: the app read it and refused the content (not an image).
  expect(res.status).toBe(415);
});
