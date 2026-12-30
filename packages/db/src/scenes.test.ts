import { afterEach, describe, expect, test } from "bun:test";
import {
  MAX_DRAWINGS_PER_SCENE,
  MAX_SCENES_PER_ROOM,
  MAX_TOKENS_PER_SCENE,
  SceneLimitError,
  openDatabaseHandle,
  sceneViewRect,
  type DatabaseHandle,
} from "./index";
import { drawing, token, user } from "./schema";

let handle: DatabaseHandle | undefined;

afterEach(async () => {
  await handle?.settings.close();
  handle = undefined;
});

async function setup() {
  handle = openDatabaseHandle(":memory:");
  const now = new Date();
  handle.auth.db
    .insert(user)
    .values({
      id: "ana",
      name: "ana",
      email: "ana@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  const mk = (name: string) =>
    handle!.rooms.create({
      name,
      systemId: "dnd5e",
      systemVersion: "5.2.1",
      createdBy: "ana",
    });
  const room = await mk("Mesa");
  const other = await mk("Otra");
  const scene = await handle.scenes.create(room.id, { name: "Cripta" });
  const otherScene = await handle.scenes.create(other.id, { name: "Torre" });
  return { ...handle, room, other, scene, otherScene };
}

const tok = { x: 1.5, y: 2, width: 1, height: 1, name: "Orco", color: "#f00" };
const stroke = {
  data: {
    kind: "stroke" as const,
    points: [
      [0, 0],
      [1, 1],
    ] as [number, number][],
  },
  color: "#000",
  thickness: 2,
};

describe("scenes repository", () => {
  test("shows one scene per room, never one of another room", async () => {
    const { scenes, room, other, scene, otherScene } = await setup();
    expect(await scenes.getShown(room.id)).toBeUndefined();
    const second = await scenes.create(room.id, { name: "Bosque" });
    expect(await scenes.show(room.id, scene.id)).toBe(true);
    expect(await scenes.show(room.id, second.id)).toBe(true);
    const shown = await scenes.getShown(room.id);
    expect(shown?.id).toBe(second.id);
    // Showing does not count as a change of the scene.
    expect(shown?.revision).toBe(1);
    expect((await scenes.get(scene.id))?.shown).toBe(false);
    // A scene of another room is refused and nothing changes.
    expect(await scenes.show(room.id, otherScene.id)).toBe(false);
    expect(await scenes.show(room.id, "missing")).toBe(false);
    expect((await scenes.getShown(room.id))?.id).toBe(second.id);
    expect(await scenes.getShown(other.id)).toBeUndefined();
    expect(await scenes.show(room.id, null)).toBe(true);
    expect(await scenes.getShown(room.id)).toBeUndefined();
  });

  test("creates scenes in order with revision 1", async () => {
    const { scenes, room, scene } = await setup();
    const second = await scenes.create(room.id, { name: "Sala", gridSize: 5 });
    expect(scene.revision).toBe(1);
    expect(second.position).toBe(scene.position + 1);
    expect((await scenes.listByRoom(room.id)).map((s) => s.name)).toEqual([
      "Cripta",
      "Sala",
    ]);
  });

  test("two writes with the same revision: one wins, one conflicts, revision rises once", async () => {
    const { scenes, scene } = await setup();
    const [a, b] = await Promise.all([
      scenes.addToken(scene.id, 1, tok),
      scenes.addToken(scene.id, 1, { ...tok, name: "Goblin" }),
    ]);
    const results = [a, b];
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([
      { ok: false, reason: "conflict" },
    ]);
    expect((await scenes.get(scene.id))?.revision).toBe(2);
    expect(await scenes.listTokens(scene.id)).toHaveLength(1);
  });

  test("a stale write of any kind changes nothing", async () => {
    const { scenes, scene } = await setup();
    const added = await scenes.addToken(scene.id, 1, tok);
    if (!added.ok) throw new Error("expected ok");
    const stale = { ok: false, reason: "conflict" } as const;
    expect(await scenes.update(scene.id, 1, { name: "X" })).toEqual(stale);
    expect(
      await scenes.updateToken(scene.id, added.token.id, 1, { x: 9 }),
    ).toEqual(stale);
    expect(await scenes.removeToken(scene.id, added.token.id, 1)).toEqual(
      stale,
    );
    expect(await scenes.addDrawing(scene.id, 1, stroke)).toEqual(stale);
    const now = await scenes.get(scene.id);
    expect(now?.revision).toBe(2);
    expect(now?.name).toBe("Cripta");
    expect((await scenes.listTokens(scene.id))[0]?.x).toBe(1.5);
  });

  test("token and drawing changes each raise the revision by one", async () => {
    const { scenes, scene } = await setup();
    const t = await scenes.addToken(scene.id, 1, tok);
    if (!t.ok) throw new Error("expected ok");
    expect(t.revision).toBe(2);
    const d = await scenes.addDrawing(scene.id, 2, stroke);
    if (!d.ok) throw new Error("expected ok");
    expect(d.revision).toBe(3);
    const moved = await scenes.updateToken(scene.id, t.token.id, 3, {
      x: 4,
      hidden: true,
    });
    expect(moved.ok && moved.revision).toBe(4);
    expect(await scenes.listTokens(scene.id)).toMatchObject([
      { x: 4, y: 2, hidden: true },
    ]);
    const hid = await scenes.updateDrawing(scene.id, d.drawing.id, 4, {
      hidden: true,
    });
    expect(hid.ok && hid.revision).toBe(5);
    expect(await scenes.listDrawings(scene.id)).toEqual([
      expect.objectContaining({ hidden: true, data: stroke.data }),
    ]);
    expect((await scenes.removeToken(scene.id, t.token.id, 5)).ok).toBe(true);
    expect((await scenes.removeDrawing(scene.id, d.drawing.id, 6)).ok).toBe(
      true,
    );
    expect((await scenes.get(scene.id))?.revision).toBe(7);
  });

  test("all drawing kinds round-trip", async () => {
    const { scenes, scene } = await setup();
    const shapes = [
      {
        kind: "line" as const,
        from: [0, 0] as [number, number],
        to: [3, 4] as [number, number],
      },
      { kind: "rectangle" as const, x: 1, y: 1, width: 2, height: 3 },
      { kind: "circle" as const, x: 0, y: 0, radius: 2.5 },
    ];
    let rev = 1;
    for (const data of shapes) {
      const r = await scenes.addDrawing(scene.id, rev, { ...stroke, data });
      if (!r.ok) throw new Error("expected ok");
      rev = r.revision;
    }
    expect((await scenes.listDrawings(scene.id)).map((d) => d.data)).toEqual(
      shapes,
    );
  });

  test("a refused token insert does not raise the revision", async () => {
    const { scenes, scene } = await setup();
    // A character that does not exist is refused before anything is written.
    expect(
      await scenes.addToken(scene.id, 1, { ...tok, characterId: "nope" }),
    ).toEqual({ ok: false, reason: "invalid_character" });
    expect((await scenes.get(scene.id))?.revision).toBe(1);
    expect(await scenes.listTokens(scene.id)).toHaveLength(0);
  });

  test("the database refuses a non-positive size even if the repository did not", async () => {
    const { auth, scenes, scene } = await setup();
    expect(() =>
      auth.db
        .insert(token)
        .values({
          id: "t",
          sceneId: scene.id,
          x: 0,
          y: 0,
          width: 0,
          height: 1,
          name: "n",
          color: "c",
          createdAt: 1,
          updatedAt: 1,
        })
        .run(),
    ).toThrow();
    expect((await scenes.get(scene.id))?.revision).toBe(1);
  });

  test("limits on tokens and drawings", async () => {
    const { auth, scenes, scene } = await setup();
    const rows = Array.from({ length: MAX_TOKENS_PER_SCENE }, (_, i) => ({
      id: `t${i}`,
      sceneId: scene.id,
      ...{ x: 0, y: 0, width: 1, height: 1, name: "n", color: "c" },
      createdAt: 1,
      updatedAt: 1,
    }));
    auth.db.insert(token).values(rows).run();
    expect(await scenes.addToken(scene.id, 1, tok)).toEqual({
      ok: false,
      reason: "limit",
    });
    const dr = Array.from({ length: MAX_DRAWINGS_PER_SCENE }, (_, i) => ({
      id: `d${i}`,
      sceneId: scene.id,
      kind: "circle",
      data: '{"x":0,"y":0,"radius":1}',
      color: "c",
      thickness: 1,
      createdAt: 1,
    }));
    auth.db.insert(drawing).values(dr).run();
    expect(await scenes.addDrawing(scene.id, 1, stroke)).toEqual({
      ok: false,
      reason: "limit",
    });
    expect((await scenes.get(scene.id))?.revision).toBe(1);
  });

  test("rejects non-finite coordinates, bad sizes and malformed strokes", async () => {
    const { scenes, scene } = await setup();
    for (const bad of [
      { ...tok, x: NaN },
      { ...tok, y: Infinity },
      { ...tok, width: 0 },
      { ...tok, height: -1 },
    ]) {
      await expect(scenes.addToken(scene.id, 1, bad)).rejects.toThrow();
    }
    await expect(
      scenes.updateToken(scene.id, "x", 1, { x: -Infinity }),
    ).rejects.toThrow();
    const bads: unknown[] = [
      { kind: "stroke", points: [[0, 0]] },
      {
        kind: "stroke",
        points: [
          [0, NaN],
          [1, 1],
        ],
      },
      { kind: "stroke", points: "nope" },
      {
        kind: "stroke",
        points: [
          [0, 0, 0],
          [1, 1],
        ],
      },
      { kind: "circle", x: 0, y: 0, radius: 0 },
      { kind: "rectangle", x: 0, y: 0, width: 1 },
      { kind: "polygon", points: [] },
    ];
    for (const data of bads) {
      await expect(
        scenes.addDrawing(scene.id, 1, { ...stroke, data } as never),
      ).rejects.toThrow();
    }
    await expect(
      scenes.create(scene.roomId, { name: "x", gridSize: 0 }),
    ).rejects.toThrow();
    await expect(
      scenes.create(scene.roomId, { name: "x", gridOffsetX: NaN }),
    ).rejects.toThrow();
    expect((await scenes.get(scene.id))?.revision).toBe(1);
  });

  test("a token or drawing of another scene cannot be touched through this one", async () => {
    const { scenes, scene, otherScene } = await setup();
    const t = await scenes.addToken(otherScene.id, 1, tok);
    const d = await scenes.addDrawing(otherScene.id, 2, stroke);
    if (!t.ok || !d.ok) throw new Error("expected ok");
    const missing = { ok: false, reason: "not_found" } as const;
    expect(await scenes.updateToken(scene.id, t.token.id, 1, { x: 7 })).toEqual(
      missing,
    );
    expect(await scenes.removeToken(scene.id, t.token.id, 1)).toEqual(missing);
    expect(
      await scenes.updateDrawing(scene.id, d.drawing.id, 1, { hidden: true }),
    ).toEqual(missing);
    expect(await scenes.removeDrawing(scene.id, d.drawing.id, 1)).toEqual(
      missing,
    );
    expect((await scenes.get(scene.id))?.revision).toBe(1);
    expect((await scenes.get(otherScene.id))?.revision).toBe(3);
    expect(await scenes.listTokens(otherScene.id)).toMatchObject([{ x: 1.5 }]);
    expect(await scenes.listDrawings(otherScene.id)).toHaveLength(1);
  });

  test("an asset from another room is refused", async () => {
    const { scenes, assets, scene, other } = await setup();
    const img = await assets.create({
      roomId: other.id,
      mimeType: "image/png",
      width: 10,
      height: 10,
      sizeBytes: 100,
      path: "assets/a.png",
      uploadedBy: "ana",
    });
    const reason = { ok: false, reason: "invalid_asset" } as const;
    expect(await scenes.update(scene.id, 1, { mapAssetId: img.id })).toEqual(
      reason,
    );
    expect(
      await scenes.addToken(scene.id, 1, { ...tok, assetId: img.id }),
    ).toEqual(reason);
    expect((await scenes.get(scene.id))?.revision).toBe(1);
    // Editing a token to point at the other room's image is refused too.
    const mine = await scenes.addToken(scene.id, 1, tok);
    expect(mine.ok).toBe(true);
    if (!mine.ok) return;
    expect(
      await scenes.updateToken(scene.id, mine.token.id, mine.revision, {
        assetId: img.id,
      }),
    ).toEqual(reason);
    expect((await scenes.get(scene.id))?.revision).toBe(mine.revision);
  });

  test("a token may show only a character of its own room", async () => {
    const { scenes, characters, room, other, scene } = await setup();
    const mine = await characters.create({
      ownerId: "ana",
      systemId: "dnd5e",
      schemaVersion: 2,
      data: { name: "Brida" },
      roomId: room.id,
    });
    const theirs = await characters.create({
      ownerId: "ana",
      systemId: "dnd5e",
      schemaVersion: 2,
      data: { name: "Oculta" },
      roomId: other.id,
    });
    expect(
      await scenes.addToken(scene.id, 1, { ...tok, characterId: theirs.id }),
    ).toEqual({ ok: false, reason: "invalid_character" });
    expect((await scenes.get(scene.id))?.revision).toBe(1);
    expect(await scenes.listTokens(scene.id)).toHaveLength(0);
    const ok = await scenes.addToken(scene.id, 1, {
      ...tok,
      characterId: mine.id,
    });
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(
      await scenes.updateToken(scene.id, ok.token.id, ok.revision, {
        characterId: theirs.id,
      }),
    ).toEqual({ ok: false, reason: "invalid_character" });
  });

  test("deleting a scene removes its tokens and drawings", async () => {
    const { scenes, scene } = await setup();
    await scenes.addToken(scene.id, 1, tok);
    expect(await scenes.delete(scene.id)).toBe(true);
    expect(await scenes.listTokens(scene.id)).toHaveLength(0);
  });
});

describe("the list of scenes", () => {
  test("duplicating copies tokens and drawings under new ids, unshown, last, and leaves the original alone", async () => {
    const { scenes, room, scene } = await setup();
    await scenes.addToken(scene.id, 1, tok);
    await scenes.addToken(scene.id, 2, {
      ...tok,
      name: "Secreto",
      hidden: true,
    });
    await scenes.addDrawing(scene.id, 3, stroke);
    await scenes.show(room.id, scene.id);
    const original = (await scenes.get(scene.id))!;
    const copy = await scenes.duplicate(scene.id, original.revision, "Copia");
    expect(copy.ok).toBe(true);
    if (!copy.ok) return;
    expect(copy.scene).toMatchObject({
      name: "Copia",
      shown: false,
      revision: 1,
      roomId: room.id,
    });
    expect(copy.scene.id).not.toBe(scene.id);
    expect(copy.scene.position).toBeGreaterThan(original.position);
    expect((await scenes.getShown(room.id))?.id).toBe(scene.id);

    const [a, b] = [
      await scenes.listTokens(scene.id),
      await scenes.listTokens(copy.scene.id),
    ];
    expect(b.map((x) => x.name)).toEqual(["Orco", "Secreto"]);
    expect(b.map((x) => x.hidden)).toEqual([false, true]);
    expect(b.map((x) => x.sceneId)).toEqual([copy.scene.id, copy.scene.id]);
    for (const token of b) expect(a.map((x) => x.id)).not.toContain(token.id);
    const [da, db] = [
      await scenes.listDrawings(scene.id),
      await scenes.listDrawings(copy.scene.id),
    ];
    expect(db).toHaveLength(1);
    expect(db[0]!.data).toEqual(da[0]!.data);
    expect(db[0]!.id).not.toBe(da[0]!.id);
    expect(await scenes.listTokens(scene.id)).toEqual(a);
    expect((await scenes.get(scene.id))!.revision).toBe(original.revision);
  });

  test("duplicating checks the revision, the scene and the limit", async () => {
    const { scenes, room, scene } = await setup();
    expect(await scenes.duplicate(scene.id, 99)).toEqual({
      ok: false,
      reason: "conflict",
    });
    expect(await scenes.duplicate("nope", 1)).toEqual({
      ok: false,
      reason: "not_found",
    });
    for (let i = 1; i < MAX_SCENES_PER_ROOM; i++) {
      await scenes.create(room.id, { name: `S${i}` });
    }
    expect(await scenes.duplicate(scene.id, 1)).toEqual({
      ok: false,
      reason: "limit",
    });
    await expect(scenes.create(room.id, { name: "x" })).rejects.toBeInstanceOf(
      SceneLimitError,
    );
    expect(await scenes.listByRoom(room.id)).toHaveLength(MAX_SCENES_PER_ROOM);
  });

  test("reordering is atomic: all of it, or nothing", async () => {
    const { scenes, room, other, scene, otherScene } = await setup();
    const b = await scenes.create(room.id, { name: "B" });
    const c = await scenes.create(room.id, { name: "C" });
    const order = async () =>
      (await scenes.listByRoom(room.id)).map((s) => s.id);
    expect(await order()).toEqual([scene.id, b.id, c.id]);

    const ok = await scenes.reorder(room.id, [c.id, scene.id, b.id]);
    expect(ok.ok).toBe(true);
    expect(await order()).toEqual([c.id, scene.id, b.id]);
    // The revisions did not move.
    expect((await scenes.get(c.id))!.revision).toBe(1);

    const before = await order();
    for (const bad of [
      [c.id, scene.id], // one missing
      [c.id, scene.id, b.id, otherScene.id], // one of another room
      [c.id, c.id, b.id], // a repeat
      [b.id, scene.id, "nope"],
    ]) {
      expect(await scenes.reorder(room.id, bad)).toEqual({
        ok: false,
        reason: "conflict",
      });
      expect(await order()).toEqual(before);
    }
    expect((await scenes.listByRoom(other.id)).map((s) => s.id)).toEqual([
      otherScene.id,
    ]);
  });

  test("removing deletes in cascade, checks the revision and spares other scenes", async () => {
    const { scenes, room, scene, otherScene } = await setup();
    const keep = await scenes.create(room.id, { name: "Queda" });
    await scenes.addToken(scene.id, 1, tok);
    await scenes.addDrawing(scene.id, 2, stroke);
    await scenes.addToken(keep.id, 1, tok);
    await scenes.show(room.id, scene.id);
    expect(await scenes.remove(scene.id, 1)).toEqual({
      ok: false,
      reason: "conflict",
    });
    expect(await scenes.get(scene.id)).toBeDefined();
    expect(await scenes.remove(scene.id, 3)).toEqual({ ok: true, revision: 3 });
    expect(await scenes.get(scene.id)).toBeUndefined();
    expect(await scenes.listTokens(scene.id)).toHaveLength(0);
    expect(await scenes.listDrawings(scene.id)).toHaveLength(0);
    expect(await scenes.getShown(room.id)).toBeUndefined();
    expect(await scenes.listTokens(keep.id)).toHaveLength(1);
    expect(await scenes.get(otherScene.id)).toBeDefined();
    expect(await scenes.remove(scene.id, 3)).toEqual({
      ok: false,
      reason: "not_found",
    });
  });
});

describe("the zone the screen shows (F4-12)", () => {
  const zone = { x: 100, y: 50, width: 400, height: 300 };

  test("saving a zone and reading it back; removing it goes back to the whole map", async () => {
    const { scenes, scene } = await setup();
    expect(sceneViewRect(scene)).toBeNull();
    const saved = await scenes.update(scene.id, scene.revision, {
      viewRect: zone,
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.revision).toBe(scene.revision + 1);
    expect(sceneViewRect((await scenes.get(scene.id))!)).toEqual(zone);
    // Other changes keep it.
    const grid = await scenes.update(scene.id, saved.revision, {
      gridSize: 64,
    });
    expect(grid.ok).toBe(true);
    expect(sceneViewRect((await scenes.get(scene.id))!)).toEqual(zone);
    // A copy has the same zone.
    const copy = await scenes.duplicate(
      scene.id,
      (await scenes.get(scene.id))!.revision,
    );
    expect(copy.ok && sceneViewRect(copy.scene)).toEqual(zone);
    // `null`: the whole map, with the four columns empty.
    const cleared = await scenes.update(
      scene.id,
      (await scenes.get(scene.id))!.revision,
      {
        viewRect: null,
      },
    );
    expect(cleared.ok).toBe(true);
    const row = (await scenes.get(scene.id))!;
    expect(sceneViewRect(row)).toBeNull();
    expect([row.viewX, row.viewY, row.viewWidth, row.viewHeight]).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });

  test("a zone inside the map is kept; one outside it, or on a stale revision, is refused and nothing changes", async () => {
    const { scenes, assets, room, scene } = await setup();
    const map = await assets.create({
      roomId: room.id,
      mimeType: "image/png",
      width: 800,
      height: 600,
      sizeBytes: 10,
      path: "assets/map.png",
      uploadedBy: "ana",
    });
    const withMap = await scenes.update(scene.id, scene.revision, {
      mapAssetId: map.id,
    });
    expect(withMap.ok).toBe(true);
    let revision = withMap.ok ? withMap.revision : -1;
    // The edge of the map is inside it.
    const edge = { x: 400, y: 300, width: 400, height: 300 };
    const ok = await scenes.update(scene.id, revision, { viewRect: edge });
    expect(ok.ok).toBe(true);
    revision = ok.ok ? ok.revision : -1;
    for (const bad of [
      { x: 401, y: 300, width: 400, height: 300 },
      { x: 0, y: 0, width: 801, height: 100 },
      { x: -1, y: 0, width: 100, height: 100 },
      { x: 0, y: 0, width: 100, height: 601 },
    ]) {
      const refused = await scenes.update(scene.id, revision, {
        viewRect: bad,
      });
      expect(refused).toEqual({ ok: false, reason: "invalid_zone" });
    }
    const stale = await scenes.update(scene.id, revision - 1, {
      viewRect: zone,
    });
    expect(stale).toEqual({ ok: false, reason: "conflict" });
    const row = (await scenes.get(scene.id))!;
    expect(row.revision).toBe(revision);
    expect(sceneViewRect(row)).toEqual(edge);
  });

  test("a zone that is too small, not finite or absurdly large is refused by validation", async () => {
    const { scenes, scene } = await setup();
    for (const bad of [
      { x: 0, y: 0, width: 7.9, height: 100 },
      { x: 0, y: 0, width: 100, height: 0 },
      { x: Number.NaN, y: 0, width: 100, height: 100 },
      { x: 0, y: Infinity, width: 100, height: 100 },
      { x: 0, y: 0, width: 2_000_000, height: 100 },
      { x: 5_000_000, y: 0, width: 100, height: 100 },
    ]) {
      await expect(
        scenes.update(scene.id, scene.revision, { viewRect: bad }),
      ).rejects.toThrow();
    }
    expect((await scenes.get(scene.id))!.revision).toBe(scene.revision);
    // Eight is the smallest side.
    const eight = await scenes.update(scene.id, scene.revision, {
      viewRect: { x: 0, y: 0, width: 8, height: 8 },
    });
    expect(eight.ok).toBe(true);
  });
});

describe("displays and assets repositories", () => {
  test("display stores a hash, lists and revokes once", async () => {
    const { displays, room } = await setup();
    const d = await displays.create({
      roomId: room.id,
      label: "TV",
      credentialHash: "hash1",
    });
    expect(d.revokedAt).toBeNull();
    expect((await displays.getByCredentialHash("hash1"))?.id).toBe(d.id);
    await displays.touch(d.id);
    expect((await displays.get(d.id))?.lastSeenAt).not.toBeNull();
    expect(await displays.revoke(d.id)).toBe(true);
    expect(await displays.revoke(d.id)).toBe(false);
    expect(await displays.listByRoom(room.id)).toHaveLength(1);
    await expect(
      displays.create({ roomId: room.id, label: "", credentialHash: "h" }),
    ).rejects.toThrow();
  });

  test("asset validates type, size and path", async () => {
    const { assets, room } = await setup();
    const ok = {
      roomId: room.id,
      mimeType: "image/webp" as const,
      width: 4,
      height: 4,
      sizeBytes: 50,
      path: "assets/x.webp",
      uploadedBy: "ana",
    };
    expect((await assets.create(ok)).id).toBeTruthy();
    for (const bad of [
      { ...ok, mimeType: "image/svg+xml" },
      { ...ok, width: 0 },
      { ...ok, sizeBytes: -1 },
      { ...ok, path: "../x.png" },
      { ...ok, path: "/etc/x.png" },
      { ...ok, path: "C:\\x.png" },
    ]) {
      await expect(assets.create(bad as never)).rejects.toThrow();
    }
    expect(await assets.listByRoom(room.id)).toHaveLength(1);
  });
});
