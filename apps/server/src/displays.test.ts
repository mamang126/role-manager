import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { websocket } from "@hono/bun";
import { hashToken } from "@role-manager/db";
import { CLOSE_CODES } from "@role-manager/protocol";
import { DISPLAY_COOKIE } from "./app";
import { createConnectionRegistry } from "./connections";
import { setRegistrationMode } from "./instance-settings";
import {
  PAIRING_COOKIE,
  PAIRING_LIMITS,
  PAIRING_MAX_FAILURES,
  PAIRING_TTL_MS,
} from "./routes/displays";
import { ORIGIN, createTestApp, type TestApp } from "./test-helpers";

/*
 * Pairing a screen (F4-11): a code shown on the screen, confirmed by the game master, and a
 * read-only credential that is handed over once, kept as a hash and revocable at once. A
 * fake clock moves the five minutes; sockets are real where a revocation has to cut one.
 */

type Json = Record<string, unknown>;
interface Account {
  cookie: string;
  id?: string;
}

let t: TestApp;
let now: number;
let server: ReturnType<typeof Bun.serve>;
let gm: Account;
let ana: Account;
let other: Account;
let roomId: string;
let otherRoomId: string;

beforeEach(async () => {
  now = Date.now();
  t = createTestApp(undefined, {
    clock: () => now,
    connections: createConnectionRegistry(),
  });
  server = Bun.serve({ port: 0, fetch: t.app.fetch, websocket });
  gm = await t.register("gm@example.com");
  await setRegistrationMode(t.handle.settings, "open");
  ana = await t.register("ana@example.com");
  other = await t.register("other@example.com");
  roomId = await makeRoom(gm, "Mesa");
  otherRoomId = await makeRoom(other, "Otra mesa");
  await t.handle.rooms.addMember(roomId, ana.id!, "player");
});

afterEach(async () => {
  await server.stop(true);
  await t.close();
});

async function makeRoom(who: Account, name: string): Promise<string> {
  const res = await t.call(who.cookie, "POST", "/api/rooms", {
    name,
    systemId: "dnd5e",
  });
  return ((await res.json()) as { id: string }).id;
}

/** The value of a cookie the response sets (`undefined` if it does not). */
function cookieOf(res: Response, name: string): string | undefined {
  for (const line of res.headers.getSetCookie()) {
    const [pair] = line.split(";");
    if (pair?.startsWith(`${name}=`)) return pair.slice(name.length + 1);
  }
  return undefined;
}

interface Screen {
  code: string;
  expiresAt: number;
  /** The pairing cookie, as the browser would send it. */
  cookie: string;
  res: Response;
}

/** A screen asks for a code. */
async function ask(
  extra: { cookie?: string; headers?: Record<string, string> } = {},
): Promise<Screen> {
  const res = await t.app.request("/api/displays/pairing", {
    method: "POST",
    headers: {
      origin: ORIGIN,
      ...(extra.cookie ? { cookie: extra.cookie } : {}),
      ...extra.headers,
    },
  });
  expect(res.status).toBe(201);
  const body = (await res.clone().json()) as {
    code: string;
    expiresAt: number;
  };
  return {
    code: body.code,
    expiresAt: body.expiresAt,
    cookie: `${PAIRING_COOKIE}=${cookieOf(res, PAIRING_COOKIE)}`,
    res,
  };
}

const poll = (cookie: string) =>
  t.app.request("/api/displays/pairing", { headers: { cookie } });

const lookup = (who: Account, code: string) =>
  t.call(who.cookie, "POST", "/api/displays/pairing/lookup", { code });

async function pairingId(code: string, who = gm): Promise<string> {
  const res = await lookup(who, code);
  expect(res.status).toBe(200);
  return ((await res.json()) as { pairingId: string }).pairingId;
}

const confirm = (
  who: Account,
  body: { pairingId: string; code: string; roomId?: string; label?: string },
) =>
  t.call(who.cookie, "POST", "/api/displays/pairing/confirm", {
    roomId,
    label: "Televisor",
    ...body,
  });

/** Asks, looks up and confirms. Returns the screen, ready to collect its credential. */
async function paired(): Promise<Screen & { id: string }> {
  const screen = await ask();
  const id = await pairingId(screen.code);
  expect((await confirm(gm, { pairingId: id, code: screen.code })).status).toBe(
    200,
  );
  return { ...screen, id };
}

/** Collects the credential, as the screen would. */
async function collect(screen: Screen): Promise<string> {
  const res = await poll(screen.cookie);
  const credential = cookieOf(res, DISPLAY_COOKIE);
  expect(credential).toBeTruthy();
  return credential!;
}

async function listed(who = gm, room = roomId) {
  const res = await t.call(who.cookie, "GET", `/api/rooms/${room}/displays`);
  return { status: res.status, body: (await res.json()) as Json[] };
}

describe("asking for a code", () => {
  test("six digits, a link for the QR, a cookie for the secret and no secret in the body", async () => {
    const screen = await ask();
    expect(screen.code).toMatch(/^\d{6}$/);
    const body = (await screen.res.json()) as Json;
    expect(body.url).toBe(`${ORIGIN}/pair?code=${screen.code}`);
    expect(screen.expiresAt).toBe(now + PAIRING_TTL_MS);
    expect(body.expiresInMs).toBe(PAIRING_TTL_MS);
    expect(Object.keys(body).sort()).toEqual([
      "code",
      "expiresAt",
      "expiresInMs",
      "url",
    ]);
    expect(screen.res.headers.get("cache-control")).toBe("no-store");
    const line = screen.res.headers
      .getSetCookie()
      .find((c) => c.startsWith(PAIRING_COOKIE))!;
    expect(line).toContain("HttpOnly");
    expect(line).toContain("SameSite=Lax");
    expect(line).toContain("Path=/api/displays");
    // The secret is not in anything the page can read.
    const secret = cookieOf(screen.res, PAIRING_COOKIE)!;
    expect(JSON.stringify(body)).not.toContain(secret);
  });

  test("it needs the Origin of PUBLIC_URL: none, or another, is refused", async () => {
    for (const headers of [
      {} as Record<string, string>,
      { origin: "https://evil.example" },
    ]) {
      const res = await t.app.request("/api/displays/pairing", {
        method: "POST",
        headers,
      });
      expect(res.status).toBe(403);
    }
  });

  test("the code is kept as a keyed hash: neither it nor its plain hash finds a request", async () => {
    const screen = await ask();
    expect(
      await t.handle.pairings.findLiveByCode(screen.code, now),
    ).toBeUndefined();
    expect(
      await t.handle.pairings.findLiveByCode(hashToken(screen.code), now),
    ).toBeUndefined();
  });

  test("the browser's name travels with the request, cut to a limit", async () => {
    const screen = await ask({ headers: { "user-agent": "X".repeat(5000) } });
    const res = await lookup(gm, screen.code);
    const body = (await res.json()) as {
      userAgent: string;
      requestedAt: number;
    };
    expect(body.userAgent).toBe("X".repeat(300));
    expect(body.requestedAt).toBe(now);
  });

  test("a new request from the same browser cancels the old one", async () => {
    const first = await ask();
    const second = await ask({ cookie: first.cookie });
    expect((await lookup(gm, first.code)).status).toBe(404);
    expect((await lookup(gm, second.code)).status).toBe(200);
    expect(((await (await poll(first.cookie)).json()) as Json).status).toBe(
      "revoked",
    );
  });

  test("requests are limited per address", async () => {
    const limited = createTestApp({ pairingRequests: { max: 2 } });
    try {
      const call = () =>
        limited.app.request("/api/displays/pairing", {
          method: "POST",
          headers: { origin: ORIGIN },
        });
      expect((await call()).status).toBe(201);
      expect((await call()).status).toBe(201);
      expect((await call()).status).toBe(429);
    } finally {
      await limited.close();
    }
  });
});

describe("the whole way", () => {
  test("pending, confirmed, and the credential comes once and only as a hash", async () => {
    const screen = await ask();
    expect(((await (await poll(screen.cookie)).json()) as Json).status).toBe(
      "pending",
    );
    const id = await pairingId(screen.code);
    const done = await confirm(gm, { pairingId: id, code: screen.code });
    expect(done.status).toBe(200);

    const first = await poll(screen.cookie);
    expect(((await first.json()) as Json).status).toBe("confirmed");
    const credential = cookieOf(first, DISPLAY_COOKIE)!;
    expect(credential.length).toBeGreaterThanOrEqual(43); // 256 bits, base64url
    const line = first.headers
      .getSetCookie()
      .find((c) => c.startsWith(DISPLAY_COOKIE))!;
    expect(line).toContain("HttpOnly");
    expect(line).toContain("SameSite=Lax");

    // Once: asking again says confirmed and gives nothing.
    const again = await poll(screen.cookie);
    expect(cookieOf(again, DISPLAY_COOKIE)).toBeUndefined();

    // Only the hash is stored.
    expect(
      await t.handle.displays.getByCredentialHash(credential),
    ).toBeUndefined();
    const display = await t.handle.displays.getByCredentialHash(
      hashToken(credential),
    );
    expect(display?.roomId).toBe(roomId);
    expect(display?.label).toBe("Televisor");
    expect((await listed()).body.map((d) => d.label)).toEqual(["Televisor"]);
    expect(JSON.stringify(await listed())).not.toContain(credential);
    expect(JSON.stringify(await listed())).not.toContain(hashToken(credential));

    const current = await t.call(
      `${DISPLAY_COOKIE}=${credential}`,
      "GET",
      "/api/displays/current",
    );
    expect(current.status).toBe(200);
  });

  test("polls that arrive together: one credential, one display", async () => {
    const screen = await paired();
    const answers = await Promise.all(
      Array.from({ length: 6 }, () => poll(screen.cookie)),
    );
    const given = answers.filter((r) => cookieOf(r, DISPLAY_COOKIE));
    expect(given).toHaveLength(1);
    expect(await listed()).toMatchObject({ body: [expect.anything()] });
  });
});

describe("a code that cannot be used", () => {
  test("expired: it cannot be looked up or confirmed, and the screen is told", async () => {
    const screen = await ask();
    const id = await pairingId(screen.code);
    now += PAIRING_TTL_MS;
    expect((await lookup(gm, screen.code)).status).toBe(404);
    expect(
      (await confirm(gm, { pairingId: id, code: screen.code })).status,
    ).toBe(400);
    const body = (await (await poll(screen.cookie)).json()) as Json;
    expect(body.status).toBe("expired");
  });

  test("confirmed but not collected in time: no credential is given", async () => {
    const screen = await paired();
    now += PAIRING_TTL_MS;
    const res = await poll(screen.cookie);
    expect(((await res.json()) as Json).status).toBe("expired");
    expect(cookieOf(res, DISPLAY_COOKIE)).toBeUndefined();
    expect((await listed()).body).toHaveLength(0);
  });

  test("confirmed near the end: the screen still has a minute to collect, and no more", async () => {
    const GRACE = 60_000;
    // Confirmed at 4:59: collected after 5:00 but inside the grace.
    const first = await ask();
    const firstId = await pairingId(first.code);
    now += PAIRING_TTL_MS - 1_000;
    expect(
      (await confirm(gm, { pairingId: firstId, code: first.code })).status,
    ).toBe(200);
    now += 30_000;
    const res = await poll(first.cookie);
    expect(((await res.json()) as Json).status).toBe("confirmed");
    expect(cookieOf(res, DISPLAY_COOKIE)).toBeTruthy();

    // Confirmed at 4:59 again, collected after the grace: expired, no credential.
    const second = await ask();
    const secondId = await pairingId(second.code);
    now += PAIRING_TTL_MS - 1_000;
    expect(
      (await confirm(gm, { pairingId: secondId, code: second.code })).status,
    ).toBe(200);
    now += GRACE;
    const late = await poll(second.cookie);
    expect(((await late.json()) as Json).status).toBe("expired");
    expect(cookieOf(late, DISPLAY_COOKIE)).toBeUndefined();
  });

  test("people who run no table cannot spend the instance-wide lookup budget", async () => {
    const { max } = PAIRING_LIMITS.lookupsAll;
    const limited = createTestApp({
      pairingLookupsAll: { max },
      pairingAttemptsByUser: { max: 1000 },
    });
    try {
      const boss = await limited.register("gm@example.com");
      await limited.call(boss.cookie, "POST", "/api/rooms", {
        name: "Mesa",
        systemId: "dnd5e",
      });
      await setRegistrationMode(limited.handle.settings, "open");
      const nobody = await limited.register("nobody@example.com");
      for (let i = 0; i < max + 5; i++) {
        const res = await limited.call(
          nobody.cookie,
          "POST",
          "/api/displays/pairing/lookup",
          { code: String(i).padStart(6, "0") },
        );
        expect(res.status).toBe(403);
      }
      const res = await limited.call(
        boss.cookie,
        "POST",
        "/api/displays/pairing/lookup",
        { code: "000000" },
      );
      expect(res.status).toBe(404);
    } finally {
      await limited.close();
    }
  });

  test("lookups are limited for the whole instance, whoever asks", async () => {
    const { max } = PAIRING_LIMITS.lookupsAll;
    const limited = createTestApp({
      pairingLookupsAll: { max },
      pairingAttemptsByUser: { max: 1000 },
    });
    try {
      const who = await limited.register("gm@example.com");
      await limited.call(who.cookie, "POST", "/api/rooms", {
        name: "Mesa",
        systemId: "dnd5e",
      });
      for (let i = 0; i < max; i++) {
        const res = await limited.call(
          who.cookie,
          "POST",
          "/api/displays/pairing/lookup",
          { code: String(i).padStart(6, "0") },
        );
        expect(res.status).toBe(404);
      }
      const over = await limited.call(
        who.cookie,
        "POST",
        "/api/displays/pairing/lookup",
        { code: String(max).padStart(6, "0") },
      );
      expect(over.status).toBe(429);
      expect(await over.json()).toEqual({ error: "too_many_requests" });
    } finally {
      await limited.close();
    }
  });

  test("guessed: five wrong codes kill the request, and the sixth is no use even if right", async () => {
    const screen = await ask();
    const id = await pairingId(screen.code);
    const wrong = screen.code === "000000" ? "000001" : "000000";
    for (let i = 0; i < PAIRING_MAX_FAILURES; i++) {
      const res = await confirm(gm, { pairingId: id, code: wrong });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_code" });
    }
    const right = await confirm(gm, { pairingId: id, code: screen.code });
    expect(right.status).toBe(400);
    expect(((await (await poll(screen.cookie)).json()) as Json).status).toBe(
      "revoked",
    );
    expect((await lookup(gm, screen.code)).status).toBe(404);
  });

  test("four wrong codes do not stop the right one", async () => {
    const screen = await ask();
    const id = await pairingId(screen.code);
    const wrong = screen.code === "000000" ? "000001" : "000000";
    for (let i = 0; i < PAIRING_MAX_FAILURES - 1; i++) {
      await confirm(gm, { pairingId: id, code: wrong });
    }
    expect(
      (await confirm(gm, { pairingId: id, code: screen.code })).status,
    ).toBe(200);
  });

  test("reused: the code gives nothing a second time, to the same master or another request", async () => {
    const screen = await paired();
    const again = await confirm(gm, {
      pairingId: screen.id,
      code: screen.code,
    });
    expect(again.status).toBe(400);
    expect(await again.json()).toEqual({ error: "invalid_code" });
    // Nobody can find it any more, and a second screen cannot ride on it.
    expect((await lookup(gm, screen.code)).status).toBe(404);
    const second = await ask();
    expect(((await (await poll(second.cookie)).json()) as Json).status).toBe(
      "pending",
    );
    expect(
      (await confirm(gm, { pairingId: screen.id, code: second.code })).status,
    ).toBe(400);
  });

  test("a code in the wrong shape is refused", async () => {
    for (const code of ["12345", "1234567", "abcdef", "12 456"]) {
      expect((await lookup(gm, code)).status).toBe(400);
    }
  });

  test("lookups and confirmations are limited per user and per address", async () => {
    for (const limits of [
      { pairingAttemptsByUser: { max: 2 } },
      { pairingAttemptsByIp: { max: 2 } },
    ]) {
      const limited = createTestApp(limits);
      try {
        const who = await limited.register("gm@example.com");
        await limited.call(who.cookie, "POST", "/api/rooms", {
          name: "Mesa",
          systemId: "dnd5e",
        });
        const call = () =>
          limited.call(who.cookie, "POST", "/api/displays/pairing/lookup", {
            code: "123456",
          });
        expect((await call()).status).toBe(404);
        expect((await call()).status).toBe(404);
        expect((await call()).status).toBe(429);
      } finally {
        await limited.close();
      }
    }
  });
});

describe("who may pair and revoke", () => {
  test("a master of another room cannot confirm into this one or revoke its screens", async () => {
    const screen = await ask();
    const id = await pairingId(screen.code, other);
    const wrongRoom = await confirm(other, {
      pairingId: id,
      code: screen.code,
      roomId,
    });
    expect(wrongRoom.status).toBe(404);
    // Nothing was used: the right master can still confirm.
    expect(
      (await confirm(gm, { pairingId: id, code: screen.code })).status,
    ).toBe(200);
    const credential = await collect(screen);
    const display = (await t.handle.displays.getByCredentialHash(
      hashToken(credential),
    ))!;
    for (const path of [roomId, otherRoomId]) {
      const res = await t.call(
        other.cookie,
        "DELETE",
        `/api/rooms/${path}/displays/${display.id}`,
      );
      expect(res.status).toBe(404);
    }
    expect((await listed(other, otherRoomId)).status).toBe(200);
    expect((await listed(other, roomId)).status).toBe(404);
    expect((await t.handle.displays.get(display.id))?.revokedAt).toBeNull();
  });

  test("a player cannot confirm, list or revoke; someone who runs no table cannot look a code up", async () => {
    const screen = await ask();
    expect((await lookup(ana, screen.code)).status).toBe(403);
    const id = await pairingId(screen.code);
    expect(
      (await confirm(ana, { pairingId: id, code: screen.code })).status,
    ).toBe(403);
    expect((await listed(ana)).status).toBe(403);
  });

  test("an archived room takes no new screens", async () => {
    const screen = await ask();
    const id = await pairingId(screen.code);
    await t.handle.rooms.archive(roomId);
    expect(
      (await confirm(gm, { pairingId: id, code: screen.code })).status,
    ).toBe(409);
  });

  test("everything needs a session", async () => {
    const calls: [string, string, unknown?][] = [
      ["POST", "/api/displays/pairing/lookup", { code: "123456" }],
      ["POST", "/api/displays/pairing/confirm", {}],
      ["GET", `/api/rooms/${roomId}/displays`],
      ["DELETE", `/api/rooms/${roomId}/displays/x`],
    ];
    for (const [method, path, body] of calls) {
      expect((await t.call(undefined, method, path, body)).status).toBe(401);
    }
  });
});

describe("revoking", () => {
  test("a connected screen is cut at once with 4403 and cannot come back", async () => {
    const screen = await paired();
    const credential = await collect(screen);
    const display = (await t.handle.displays.getByCredentialHash(
      hashToken(credential),
    ))!;
    const open = () =>
      new Promise<WebSocket>((resolve, reject) => {
        const ws = new WebSocket(`ws://localhost:${server.port}/ws/display`, {
          headers: {
            origin: ORIGIN,
            cookie: `${DISPLAY_COOKIE}=${credential}`,
          },
        } as never);
        ws.onopen = () => resolve(ws);
        ws.onerror = () => reject(new Error("refused"));
      });
    const ws = await open();
    const closed = new Promise<number>((resolve) => {
      ws.onclose = (e) => resolve(e.code);
    });
    const res = await t.call(
      gm.cookie,
      "DELETE",
      `/api/rooms/${roomId}/displays/${display.id}`,
    );
    expect(res.status).toBe(200);
    expect(await closed).toBe(CLOSE_CODES.forbidden);

    // It cannot connect again, and its cookie is no longer any use.
    await expect(open()).rejects.toThrow();
    const current = await t.call(
      `${DISPLAY_COOKIE}=${credential}`,
      "GET",
      "/api/displays/current",
    );
    expect(current.status).toBe(401);
    expect(cookieOf(current, DISPLAY_COOKIE)).toBe("");
    expect((await listed()).body[0]).toMatchObject({ revoked: true });
    // Revoking twice finds nothing to revoke.
    expect(
      (
        await t.call(
          gm.cookie,
          "DELETE",
          `/api/rooms/${roomId}/displays/${display.id}`,
        )
      ).status,
    ).toBe(404);
    // Its own request now reads as revoked.
    expect(((await (await poll(screen.cookie)).json()) as Json).status).toBe(
      "revoked",
    );
  });
});

describe("a screen cannot write", () => {
  test("its cookie is refused by every route that changes anything", async () => {
    const credential = await collect(await paired());
    const cookie = `${DISPLAY_COOKIE}=${credential}`;
    const form = new FormData();
    form.set("kind", "map");
    form.set("file", new File([new Uint8Array(8)], "m.png"));
    const writes: [string, string, unknown][] = [
      ["POST", "/api/rooms", { name: "X", systemId: "dnd5e" }],
      ["PATCH", `/api/rooms/${roomId}`, { name: "X" }],
      ["POST", `/api/rooms/${roomId}/invitations`, {}],
      ["POST", "/api/characters", { name: "X" }],
      ["POST", "/api/rolls", { formula: "1d20" }],
      ["POST", `/api/rooms/${roomId}/assets`, form],
      ["POST", "/api/displays/pairing/lookup", { code: "123456" }],
      ["POST", "/api/displays/pairing/confirm", {}],
      ["GET", `/api/rooms/${roomId}/displays`, undefined],
    ];
    for (const [method, path, body] of writes) {
      const res = await t.app.request(path, {
        method,
        headers: {
          origin: ORIGIN,
          cookie,
          ...(body && !(body instanceof FormData)
            ? { "content-type": "application/json" }
            : {}),
        },
        body:
          body instanceof FormData
            ? body
            : body
              ? JSON.stringify(body)
              : undefined,
      });
      expect([401, 403]).toContain(res.status);
    }
    const display = (await t.handle.displays.getByCredentialHash(
      hashToken(credential),
    ))!;
    const revoke = await t.app.request(
      `/api/rooms/${roomId}/displays/${display.id}`,
      { method: "DELETE", headers: { origin: ORIGIN, cookie } },
    );
    expect([401, 403]).toContain(revoke.status);
    expect((await t.handle.displays.get(display.id))?.revokedAt).toBeNull();
  });
});
