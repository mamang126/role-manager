import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { hashToken, randomToken } from "@role-manager/db";
import { deflateSync } from "node:zlib";
import { DISPLAY_COOKIE } from "./app";
import { IMAGE_LIMITS, readHeader, sanitizeGif } from "./images";
import { ORIGIN, createTestApp, type TestApp } from "./test-helpers";

/*
 * Image uploads (F4-5): validation by content, limits before decoding, cleaning, storage
 * and who may read each file. The images are built here byte by byte.
 */

const MARKER = "SECRETGPS";

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function u32(n: number): number[] {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const body = new Uint8Array([...Buffer.from(type, "ascii"), ...data]);
  return new Uint8Array([...u32(data.length), ...body, ...u32(crc32(body))]);
}
function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** A grey PNG of one colour (compresses to almost nothing), optionally with a text chunk. */
function png(width: number, height: number, text?: string): Uint8Array {
  const ihdr = new Uint8Array([...u32(width), ...u32(height), 8, 0, 0, 0, 0]);
  const row = new Uint8Array(1 + width); // filter byte 0 + pixels
  row.fill(200, 1);
  const raw = new Uint8Array(row.length * height);
  for (let y = 0; y < height; y++) raw.set(row, y * row.length);
  return concat(
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    chunk("IHDR", ihdr),
    ...(text
      ? [chunk("tEXt", new TextEncoder().encode(`Comment\0${text}`))]
      : []),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", new Uint8Array()),
  );
}

const text = (s: string) => new TextEncoder().encode(s);
const contains = (bytes: Uint8Array, s: string) =>
  Buffer.from(bytes).includes(Buffer.from(s));

async function jpegWithExif(): Promise<Uint8Array> {
  const plain = await new Bun.Image(png(40, 30)).jpeg().bytes();
  const exif = concat(text("Exif\0\0"), text(MARKER));
  const segment = concat(
    Uint8Array.of(0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 255),
    exif,
  );
  return concat(plain.subarray(0, 2), segment, plain.subarray(2));
}

async function webpWithExif(): Promise<Uint8Array> {
  const plain = await new Bun.Image(png(40, 30)).webp().bytes();
  const data = text(MARKER + "!"); // even length
  const extra = concat(text("EXIF"), Uint8Array.of(data.length, 0, 0, 0), data);
  const out = concat(plain, extra);
  new DataView(out.buffer).setUint32(4, out.length - 8, true);
  return out;
}

/** A GIF of two 2x2 frames, with a comment, a text extension and a foreign application block. */
function gif(): Uint8Array {
  const header = [
    ...text("GIF89a"),
    2,
    0,
    2,
    0,
    0x80,
    0,
    0, // 2x2, global table of 2 colours
    0,
    0,
    0,
    255,
    255,
    255,
  ];
  const loop = [0x21, 0xff, 11, ...text("NETSCAPE2.0"), 3, 1, 0, 0, 0];
  const foreign = [0x21, 0xff, 11, ...text("XMP DataXMP"), 3, 1, 2, 3, 0];
  const comment = [0x21, 0xfe, MARKER.length, ...text(MARKER), 0];
  const frame = [
    0x21,
    0xf9,
    4,
    0,
    10,
    0,
    0,
    0, // graphic control, 100 ms
    0x2c,
    0,
    0,
    0,
    0,
    2,
    0,
    2,
    0,
    0, // image descriptor
    2,
    2,
    0x44,
    0x01,
    0, // LZW data
  ];
  return Uint8Array.from([
    ...header,
    ...loop,
    ...comment,
    ...foreign,
    ...frame,
    ...comment,
    ...frame,
    0x3b,
  ]);
}

let t: TestApp;
let gm: { cookie: string; id?: string };
let ana: { cookie: string; id?: string };
let outsider: { cookie: string; id?: string };
let roomId: string;
let otherRoomId: string;

beforeEach(async () => {
  t = createTestApp();
  gm = await t.register("gm@example.com");
  const { setRegistrationMode } = await import("./instance-settings");
  await setRegistrationMode(t.handle.settings, "open");
  ana = await t.register("ana@example.com");
  outsider = await t.register("out@example.com");
  const make = async (name: string) =>
    (
      (await (
        await t.call(gm.cookie, "POST", "/api/rooms", {
          name,
          systemId: "dnd5e",
        })
      ).json()) as { id: string }
    ).id;
  roomId = await make("Mesa");
  otherRoomId = await make("Otra");
  await t.handle.rooms.addMember(roomId, ana.id!, "player");
});

afterEach(() => t.close());

function upload(
  cookie: string,
  room: string,
  bytes: Uint8Array,
  fields: Record<string, string> = { kind: "map" },
  filename = "map.png",
  type = "image/png",
) {
  const form = new FormData();
  form.set("file", new File([bytes], filename, { type }));
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return Promise.resolve(
    t.app.request(`/api/rooms/${room}/assets`, {
      method: "POST",
      headers: { origin: ORIGIN, cookie },
      body: form,
    }),
  );
}

const read = (cookie: string | undefined, id: string, extra = {}) =>
  Promise.resolve(
    t.app.request(`/api/assets/${id}`, {
      headers: { ...(cookie ? { cookie } : {}), ...extra },
    }),
  );

async function uploadOk(
  cookie: string,
  bytes: Uint8Array,
  fields?: Record<string, string>,
  room = roomId,
) {
  const res = await upload(cookie, room, bytes, fields);
  expect(res.status).toBe(201);
  return (await res.json()) as {
    id: string;
    mimeType: string;
    width: number;
    height: number;
    sizeBytes: number;
  };
}

describe("validation by content", () => {
  test("an SVG renamed to .png with an image MIME type is refused", async () => {
    const svg = text(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    const res = await upload(gm.cookie, roomId, svg, { kind: "map" }, "a.png");
    expect(res.status).toBe(415);
    expect(await res.json()).toEqual({ error: "unsupported_format" });
    expect(await t.handle.assets.listByRoom(roomId)).toHaveLength(0);
  });

  test("any other content is refused, whatever it is called", async () => {
    for (const bytes of [text("hello"), text("%PDF-1.4"), new Uint8Array(0)]) {
      const res = await upload(gm.cookie, roomId, bytes);
      expect(res.status).toBe(415);
    }
  });

  test("a huge image that compresses to almost nothing is refused before decoding", async () => {
    const big = png(5000, 5000);
    expect(big.length).toBeLessThan(200_000);
    const res = await upload(gm.cookie, roomId, big);
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "too_large_dimensions" });
  });

  test("a header that claims an enormous canvas is refused without any pixel data", async () => {
    const claim = png(1, 1);
    // Rewrite IHDR width and height to 60000 x 60000 (the CRC no longer matches: never read).
    new DataView(claim.buffer).setUint32(16, 60000);
    new DataView(claim.buffer).setUint32(20, 60000);
    const res = await upload(gm.cookie, roomId, claim);
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "too_large_dimensions" });
  });

  test("a file above the size limit is refused", async () => {
    const huge = new Uint8Array(IMAGE_LIMITS.maxBytes + 1024);
    huge.set(png(2, 2));
    const res = await upload(gm.cookie, roomId, huge);
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "too_large_file" });
    // Far above it: stopped while reading, not after.
    const enormous = new Uint8Array(IMAGE_LIMITS.maxBytes * 2);
    const res2 = await upload(gm.cookie, roomId, enormous);
    expect(res2.status).toBe(413);
  });

  test("a damaged image is refused", async () => {
    const broken = png(200, 200).subarray(0, 50);
    const res = await upload(gm.cookie, roomId, broken);
    expect(res.status).toBe(400);
  });
});

describe("cleaning and storage", () => {
  test("a PNG is accepted and loses its text chunks", async () => {
    const input = png(40, 30, MARKER);
    expect(contains(input, MARKER)).toBe(true);
    const stored = await uploadOk(gm.cookie, input);
    expect(stored).toMatchObject({
      mimeType: "image/png",
      width: 40,
      height: 30,
    });
    const res = await read(gm.cookie, stored.id);
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(readHeader(bytes)).toMatchObject({ mimeType: "image/png" });
    expect(contains(bytes, MARKER)).toBe(false);
    expect(bytes.length).toBe(stored.sizeBytes);
  });

  test("a JPEG is accepted and loses its EXIF", async () => {
    const input = await jpegWithExif();
    expect(contains(input, MARKER)).toBe(true);
    const stored = await uploadOk(gm.cookie, input);
    expect(stored).toMatchObject({
      mimeType: "image/jpeg",
      width: 40,
      height: 30,
    });
    const res = await read(gm.cookie, stored.id);
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(readHeader(bytes).mimeType).toBe("image/jpeg");
    expect(contains(bytes, MARKER)).toBe(false);
    expect(contains(bytes, "Exif")).toBe(false);
  });

  test("a WebP is accepted and loses its EXIF", async () => {
    const input = await webpWithExif();
    expect(contains(input, MARKER)).toBe(true);
    const stored = await uploadOk(gm.cookie, input);
    expect(stored).toMatchObject({
      mimeType: "image/webp",
      width: 40,
      height: 30,
    });
    const res = await read(gm.cookie, stored.id);
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(readHeader(bytes).mimeType).toBe("image/webp");
    expect(contains(bytes, MARKER)).toBe(false);
    expect(contains(bytes, "EXIF")).toBe(false);
  });

  test("a GIF of two frames keeps both and the loop, and loses comments and foreign blocks", async () => {
    const input = gif();
    const stored = await uploadOk(gm.cookie, input);
    expect(stored).toMatchObject({
      mimeType: "image/gif",
      width: 2,
      height: 2,
    });
    const bytes = new Uint8Array(
      await (await read(gm.cookie, stored.id)).arrayBuffer(),
    );
    expect(contains(bytes, MARKER)).toBe(false);
    expect(contains(bytes, "XMP Data")).toBe(false);
    expect(contains(bytes, "NETSCAPE2.0")).toBe(true);
    const cleaned = sanitizeGif(bytes);
    expect(cleaned.frames).toBe(2);
    expect(cleaned.bytes).toEqual(bytes);
    expect(bytes.length).toBeLessThan(input.length);
  });

  test("the NETSCAPE2.0 block is written again: hidden sub-blocks are lost, the loop count stays", () => {
    const base = gif();
    const hidden = text("SECRET-PAYLOAD");
    const loop = [0x21, 0xff, 11, ...text("NETSCAPE2.0"), 3, 1, 7, 0, 0];
    const loopWithExtra = [
      0x21,
      0xff,
      11,
      ...text("NETSCAPE2.0"),
      3,
      1,
      7,
      0,
      hidden.length,
      ...hidden,
      0,
    ];
    const at = (arr: Uint8Array, needle: number[]) =>
      arr.findIndex((_, i) => needle.every((v, k) => arr[i + k] === v));
    const start = at(base, [0x21, 0xff, 11, ...text("NETSCAPE2.0")]);
    const input = concat(
      base.subarray(0, start),
      Uint8Array.from(loopWithExtra),
      base.subarray(start + 19),
    );
    expect(contains(input, "SECRET-PAYLOAD")).toBe(true);
    const out = sanitizeGif(input);
    expect(contains(out.bytes, "SECRET-PAYLOAD")).toBe(false);
    expect(out.frames).toBe(2);
    expect(at(out.bytes, loop)).toBeGreaterThan(0);
    // The result is still a valid GIF.
    expect(sanitizeGif(out.bytes).frames).toBe(2);
  });

  test("a GIF frame larger than the canvas is refused; one that fits is accepted", async () => {
    const base = gif();
    const frameAt = (arr: Uint8Array) =>
      arr.findIndex(
        (v, i) => v === 0x2c && arr[i + 5] === 2 && arr[i + 7] === 2,
      );
    const big = Uint8Array.from(base);
    const at = frameAt(big);
    big[at + 5] = 0xff;
    big[at + 6] = 0xff;
    big[at + 7] = 0xff;
    big[at + 8] = 0xff;
    expect(() => sanitizeGif(big)).toThrow();
    const res = await upload(gm.cookie, roomId, big);
    expect(res.status).toBeGreaterThanOrEqual(400);
    // Smaller than the canvas (1x1 inside 2x2) fits.
    const small = Uint8Array.from(base);
    small[at + 5] = 1;
    small[at + 7] = 1;
    expect(sanitizeGif(small).frames).toBe(2);
    expect(sanitizeGif(small).pixels).toBe(5);
    expect(sanitizeGif(base).pixels).toBe(8);
  });

  test("a GIF with more frames than allowed is refused", async () => {
    const one = gif();
    // header (13 + 6 palette) + loop block (19); a frame is 19 bytes of graphic control + image.
    const head = one.subarray(0, 19 + 19);
    const frame = Uint8Array.of(
      0x21,
      0xf9,
      4,
      0,
      10,
      0,
      0,
      0,
      0x2c,
      0,
      0,
      0,
      0,
      2,
      0,
      2,
      0,
      0,
      2,
      2,
      0x44,
      0x01,
      0,
    );
    const frames = Array.from(
      { length: IMAGE_LIMITS.maxGifFrames + 1 },
      () => frame,
    );
    const res = await upload(
      gm.cookie,
      roomId,
      concat(head, ...frames, Uint8Array.of(0x3b)),
    );
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "too_many_frames" });
  });

  test("the file gets a random name inside the data folder and the row stores the relative path", async () => {
    const stored = await uploadOk(gm.cookie, png(4, 4));
    const row = (await t.handle.assets.get(stored.id))!;
    expect(row.path).toMatch(/^assets\/[0-9a-f-]{36}\.png$/);
    expect(row.uploadedBy).toBe(gm.id!);
    expect(row.roomId).toBe(roomId);
  });
});

describe("who may upload", () => {
  test("a player cannot upload a map; the game master can", async () => {
    const denied = await upload(ana.cookie, roomId, png(4, 4));
    expect(denied.status).toBe(403);
    expect(await t.handle.assets.listByRoom(roomId)).toHaveLength(0);
    expect((await upload(gm.cookie, roomId, png(4, 4))).status).toBe(201);
  });

  test("someone from another room, or nobody, cannot upload", async () => {
    expect((await upload(outsider.cookie, roomId, png(4, 4))).status).toBe(404);
    const anonymous = await t.app.request(`/api/rooms/${roomId}/assets`, {
      method: "POST",
      headers: { origin: ORIGIN },
      body: new FormData(),
    });
    expect(anonymous.status).toBe(401);
  });

  test("a portrait: its owner and the game master may upload it, other players may not", async () => {
    const mine = await t.handle.characters.create({
      ownerId: ana.id!,
      roomId,
      systemId: "dnd5e",
      schemaVersion: 1,
      status: "draft",
      data: {},
    });
    const fields = { kind: "portrait", characterId: mine.id };
    expect((await upload(ana.cookie, roomId, png(4, 4), fields)).status).toBe(
      201,
    );
    expect((await upload(gm.cookie, roomId, png(4, 4), fields)).status).toBe(
      201,
    );
    const bob = await t.register("bob@example.com");
    await t.handle.rooms.addMember(roomId, bob.id!, "player");
    expect((await upload(bob.cookie, roomId, png(4, 4), fields)).status).toBe(
      403,
    );
    // A character of another room is not found from this one.
    const elsewhere = await t.handle.characters.create({
      ownerId: ana.id!,
      roomId: null,
      systemId: "dnd5e",
      schemaVersion: 1,
      status: "draft",
      data: {},
    });
    expect(
      (
        await upload(ana.cookie, roomId, png(4, 4), {
          kind: "portrait",
          characterId: elsewhere.id,
        })
      ).status,
    ).toBe(404);
  });

  test("an unknown kind is refused", async () => {
    const res = await upload(gm.cookie, roomId, png(4, 4), { kind: "other" });
    expect(res.status).toBe(400);
  });
});

describe("who may read", () => {
  async function scene() {
    const s = await t.handle.scenes.create(roomId, { name: "Cripta" });
    return s;
  }

  test("the game master sees a map that is not shown; a player does not", async () => {
    const map = await uploadOk(gm.cookie, png(8, 8));
    const s = await scene();
    await t.handle.scenes.update(s.id, s.revision, { mapAssetId: map.id });
    expect((await read(gm.cookie, map.id)).status).toBe(200);
    const hidden = await read(ana.cookie, map.id);
    expect(hidden.status).toBe(404);
    expect(await hidden.json()).toEqual({ error: "not_found" });
  });

  test("a player sees the map of the scene on the table, with the right headers", async () => {
    const map = await uploadOk(gm.cookie, png(8, 8));
    const s = await scene();
    await t.handle.scenes.update(s.id, s.revision, { mapAssetId: map.id });
    await t.handle.scenes.show(roomId, s.id);
    const res = await read(ana.cookie, map.id);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toMatch(/^private, max-age=\d+$/);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    // Taken off the table, it is hidden again.
    await t.handle.scenes.show(roomId, null);
    expect((await read(ana.cookie, map.id)).status).toBe(404);
  });

  test("a hidden token's picture is not served to players; a visible one is", async () => {
    const secret = await uploadOk(gm.cookie, png(8, 8), { kind: "token" });
    const seen = await uploadOk(gm.cookie, png(9, 9), { kind: "token" });
    const s = await scene();
    const first = await t.handle.scenes.addToken(s.id, s.revision, {
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      name: "Emboscada",
      color: "#ff0000",
      hidden: true,
      assetId: secret.id,
    });
    if (!first.ok) throw new Error("token not added");
    const second = await t.handle.scenes.addToken(s.id, first.revision, {
      x: 1,
      y: 1,
      width: 1,
      height: 1,
      name: "Guardia",
      color: "#00ff00",
      assetId: seen.id,
    });
    if (!second.ok) throw new Error("token not added");
    await t.handle.scenes.show(roomId, s.id);
    expect((await read(ana.cookie, secret.id)).status).toBe(404);
    expect((await read(ana.cookie, seen.id)).status).toBe(200);
    expect((await read(gm.cookie, secret.id)).status).toBe(200);
    // The same token, once revealed.
    await t.handle.scenes.updateToken(s.id, first.token.id, second.revision, {
      hidden: false,
    });
    expect((await read(ana.cookie, secret.id)).status).toBe(200);
  });

  test("in a dungeon, the picture of a token in the dark is not served", async () => {
    const portrait = await uploadOk(gm.cookie, png(8, 8), { kind: "token" });
    const s = await t.handle.scenes.create(roomId, {
      name: "Mazmorra",
      gridSize: 50,
      dungeon: {
        name: "Mazmorra",
        width: 10,
        height: 5,
        areas: [{ id: 0, kind: "room", rects: [[1, 1, 3, 3]] }],
        doors: [],
        stairs: [],
        traps: [],
        props: [],
      },
      dungeonState: { revealed: [], open: [], found: [], traps: [] },
    });
    const added = await t.handle.scenes.addToken(s.id, s.revision, {
      x: 50,
      y: 50,
      width: 50,
      height: 50,
      name: "Acechador",
      color: "#ff0000",
      assetId: portrait.id,
    });
    if (!added.ok) throw new Error("token not added");
    await t.handle.scenes.show(roomId, s.id);
    expect((await read(ana.cookie, portrait.id)).status).toBe(404);
    const revealed = await t.handle.scenes.update(s.id, added.revision, {
      dungeonState: { revealed: [0], open: [], found: [], traps: [] },
    });
    expect(revealed.ok).toBe(true);
    expect((await read(ana.cookie, portrait.id)).status).toBe(200);
  });

  test("an asset from another room is a 404, shown or not", async () => {
    const map = await uploadOk(gm.cookie, png(8, 8));
    const s = await scene();
    await t.handle.scenes.update(s.id, s.revision, { mapAssetId: map.id });
    await t.handle.scenes.show(roomId, s.id);
    expect((await read(outsider.cookie, map.id)).status).toBe(404);
    // A member of a different room gets the same answer as for one that does not exist.
    const unknown = await read(outsider.cookie, crypto.randomUUID());
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toEqual(
      await (await read(outsider.cookie, map.id)).json(),
    );
    // Without a session the answer is the same for an id that exists and one that does not.
    const anonExisting = await read(undefined, map.id);
    const anonUnknown = await read(undefined, crypto.randomUUID());
    expect(anonExisting.status).toBe(404);
    expect(anonUnknown.status).toBe(404);
    expect(await anonExisting.text()).toBe(await anonUnknown.text());
    // The other room of the same game master is its own world.
    const alien = await uploadOk(gm.cookie, png(8, 8), undefined, otherRoomId);
    expect((await read(ana.cookie, alien.id)).status).toBe(404);
  });

  test("a screen sees only what its public view shows", async () => {
    const map = await uploadOk(gm.cookie, png(8, 8));
    const spare = await uploadOk(gm.cookie, png(9, 9));
    const s = await scene();
    await t.handle.scenes.update(s.id, s.revision, { mapAssetId: map.id });
    await t.handle.scenes.show(roomId, s.id);
    const credential = randomToken();
    await t.handle.displays.create({
      roomId,
      label: "TV",
      credentialHash: hashToken(credential),
    });
    const cookie = `${DISPLAY_COOKIE}=${credential}`;
    expect((await read(cookie, map.id)).status).toBe(200);
    expect((await read(cookie, spare.id)).status).toBe(404);
  });
});

describe("data folder", () => {
  test("an in-memory database does not put files in the working directory", async () => {
    const { loadConfig } = await import("./config");
    const { tmpdir } = await import("node:os");
    const { resolve } = await import("node:path");
    const base = {
      PUBLIC_URL: "http://localhost:3000",
      BETTER_AUTH_SECRET: "x".repeat(32),
    };
    const memory = loadConfig({ ...base, DATABASE_PATH: ":memory:" });
    expect(resolve(memory.dataDir).startsWith(resolve(process.cwd()))).toBe(
      false,
    );
    expect(resolve(memory.dataDir).startsWith(resolve(tmpdir()))).toBe(true);
    // A real file keeps its files next to it.
    const real = loadConfig({
      ...base,
      DATABASE_PATH: resolve(tmpdir(), "rm-x", "app.db"),
    });
    expect(real.dataDir).toBe(resolve(tmpdir(), "rm-x"));
  });
});
