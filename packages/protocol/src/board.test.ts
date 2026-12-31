import { describe, expect, test } from "bun:test";
import {
  BOARD_INTENT_TYPES,
  BOARD_MAX_COORDINATE,
  BOARD_MAX_STROKE_POINTS,
  BoardRejectedEventSchema,
  GmBoardEventSchema,
  isBoardIntent,
  PublicBoardEventSchema,
  PublicSceneSchema,
  PublicTokenSchema,
} from "./board";
import { MAX_MESSAGE_BYTES, messageSchemas } from "./messages";
import { parseIncomingMessage } from "./parse";

const where = { roomId: "room-1", sceneId: "scene-1" };
/** Where an intent goes, with the answer key and the revision the client had. */
const change = { ...where, requestId: "req-1", expectedRevision: 3 };
const parse = (value: unknown) => parseIncomingMessage(JSON.stringify(value));

const publicToken = {
  id: "t1",
  x: 1,
  y: 2,
  width: 1,
  height: 1,
  name: "Goblin",
  color: "#00ff00",
  assetId: null,
};

describe("board intents", () => {
  test("accepts every intent in its valid form", () => {
    const intents = [
      {
        type: "token.add",
        ...change,
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        name: "Goblin",
        color: "#0f0",
        hidden: true,
      },
      { type: "token.move", ...change, tokenId: "t1", x: 3.5, y: -2 },
      { type: "token.update", ...change, tokenId: "t1", hidden: false },
      { type: "token.update", ...change, tokenId: "t1", characterId: null },
      { type: "token.remove", ...change, tokenId: "t1" },
      {
        type: "drawing.add",
        ...change,
        data: { kind: "circle", x: 1, y: 1, radius: 2 },
        color: "red",
        thickness: 1,
      },
      { type: "drawing.update", ...change, drawingId: "d1", hidden: true },
      { type: "drawing.remove", ...change, drawingId: "d1" },
      { type: "scene.update", ...change, gridSize: 10, mapAssetId: null },
      {
        type: "display.view",
        ...where,
        requestId: "r1",
        rect: { x: 0, y: 0, width: 8, height: 8 },
      },
      { type: "display.view", ...change, rect: null },
    ];
    for (const intent of intents) {
      expect(parse(intent)).toEqual({ ok: true, message: intent as never });
    }
  });

  test("rejects unknown keys, empty updates and impossible numbers", () => {
    const bad = [
      // A move carries only the final position.
      { type: "token.move", ...change, tokenId: "t1", x: 1, y: 1, name: "x" },
      { type: "token.update", ...change, tokenId: "t1" },
      { type: "drawing.update", ...change, drawingId: "d1" },
      { type: "scene.update", ...where },
      // The zone of the screen: at least 8 units a side, finite, no extra keys, never empty.
      ...[
        { x: 0, y: 0, width: 7, height: 100 },
        { x: 0, y: 0, width: 100, height: 7.99 },
        { x: 0, y: 0, width: 0, height: 100 },
        { x: 0, y: 0, width: 2_000_000, height: 100 },
        { x: 1e12, y: 0, width: 100, height: 100 },
        { x: Infinity, y: 0, width: 100, height: 100 },
        { x: 0, y: 0, width: 100, height: 100, extra: 1 },
        { x: 0, y: 0, width: 100 },
      ].map((rect) => ({ type: "display.view", ...change, rect })),
      { type: "display.view", ...change },
      // The scene name is not something the grid intent changes.
      { type: "scene.update", ...change, name: "Lair" },
      { type: "token.move", ...change, tokenId: "t1", x: 1e12, y: 0 },
      { type: "token.update", ...change, tokenId: "t1", width: 0 },
      { type: "token.update", ...change, tokenId: "t1", name: "   " },
      { type: "token.remove", roomId: "room-1", tokenId: "t1" },
      {
        type: "drawing.add",
        ...change,
        data: {
          kind: "stroke",
          points: Array.from({ length: BOARD_MAX_STROKE_POINTS + 1 }, () => [
            0, 0,
          ]),
        },
        color: "red",
        thickness: 1,
      },
      {
        type: "drawing.add",
        ...change,
        data: { kind: "line", from: [0, 0], to: [1, 1], extra: true },
        color: "red",
        thickness: 1,
      },
    ];
    for (const intent of bad) {
      expect(parse(intent)).toEqual({ ok: false, reason: "invalid_message" });
    }
  });

  test("rejects non-finite numbers", () => {
    expect(
      parseIncomingMessage(
        '{"type":"token.move","roomId":"r","sceneId":"s","requestId":"q","expectedRevision":1,"tokenId":"t","x":1e999,"y":0}',
      ),
    ).toEqual({ ok: false, reason: "invalid_message" });
  });
});

describe("live board messages (F4-4)", () => {
  test("a saved change needs its request id and the revision the client had", () => {
    const move = { type: "token.move", ...change, tokenId: "t1", x: 1, y: 1 };
    expect(parse(move).ok).toBe(true);
    const { requestId: _q, ...noRequest } = move;
    const { expectedRevision: _r, ...noRevision } = move;
    for (const bad of [
      noRequest,
      noRevision,
      { ...move, expectedRevision: -1 },
      { ...move, expectedRevision: 1.5 },
      { ...move, requestId: "" },
      { ...move, requestId: "has space" },
      { ...move, requestId: "x".repeat(65) },
      // Only keys that say where are not a change.
      { type: "token.update", ...change, tokenId: "t1" },
    ]) {
      expect(parse(bad)).toEqual({ ok: false, reason: "invalid_message" });
    }
  });

  test("drag, show and sync have their own shapes", () => {
    const good = [
      { type: "token.drag", ...where, tokenId: "t1", x: 1, y: 2 },
      { type: "scene.show", roomId: "room-1", sceneId: "s", requestId: "r1" },
      { type: "scene.show", roomId: "room-1", sceneId: null, requestId: "r1" },
      { type: "board.sync", roomId: "room-1" },
      { type: "board.sync", roomId: "room-1", sceneId: "s" },
    ];
    for (const message of good) {
      expect(parse(message)).toEqual({ ok: true, message: message as never });
    }
    const bad = [
      // A drag is never saved: it carries no revision.
      { type: "token.drag", ...change, tokenId: "t1", x: 1, y: 2 },
      { type: "token.drag", ...where, tokenId: "t1", x: 1, y: 2, name: "x" },
      { type: "scene.show", roomId: "room-1", sceneId: "s" },
      { type: "board.sync", roomId: "room-1", seq: 3 },
    ];
    for (const message of bad) {
      expect(parse(message)).toEqual({ ok: false, reason: "invalid_message" });
    }
  });

  test("only intents count as intents; events from a client are not", () => {
    expect(isBoardIntent({ type: "token.move" })).toBe(true);
    expect(isBoardIntent({ type: "board.sync" })).toBe(true);
    for (const type of [
      "token.created",
      "token.updated",
      "token.dragged",
      "scene.snapshot",
      "scene.shown",
      "board.accepted",
      "board.rejected",
      "ping",
      "room.subscribe",
    ]) {
      expect(isBoardIntent({ type })).toBe(false);
    }
    // Every intent type has a schema.
    for (const type of BOARD_INTENT_TYPES) {
      expect(Object.hasOwn(messageSchemas, type)).toBe(true);
    }
  });

  test("rejections name only the repository's reasons", () => {
    const rejected = {
      type: "board.rejected",
      roomId: "room-1",
      sceneId: "s",
      requestId: "r1",
      reason: "conflict",
    };
    expect(BoardRejectedEventSchema.safeParse(rejected).success).toBe(true);
    expect(
      BoardRejectedEventSchema.safeParse({ ...rejected, reason: "forbidden" })
        .success,
    ).toBe(false);
    expect(
      BoardRejectedEventSchema.safeParse({ ...rejected, revision: 3 }).success,
    ).toBe(false);
  });

  test("the largest valid drawing fits in one message", () => {
    // The longest number JSON writes for a double within the board's range.
    const longest = -2.2250738585072014e-308;
    expect(JSON.stringify(longest)).toHaveLength(24);
    const message = JSON.stringify({
      type: "drawing.add",
      ...change,
      requestId: "x".repeat(64),
      expectedRevision: Number.MAX_SAFE_INTEGER,
      data: {
        kind: "stroke",
        points: Array.from({ length: BOARD_MAX_STROKE_POINTS }, () => [
          longest,
          longest,
        ]),
      },
      color: "x".repeat(32),
      thickness: BOARD_MAX_COORDINATE,
    });
    expect(parseIncomingMessage(message).ok).toBe(true);
    expect(Buffer.byteLength(message, "utf8")).toBeLessThan(MAX_MESSAGE_BYTES);
  });
});

describe("board events", () => {
  test("public shapes refuse anything private", () => {
    expect(PublicTokenSchema.safeParse(publicToken).success).toBe(true);
    for (const extra of [
      { hidden: false },
      { characterId: null },
      { createdAt: 1 },
    ]) {
      expect(
        PublicTokenSchema.safeParse({ ...publicToken, ...extra }).success,
      ).toBe(false);
    }
    const scene = {
      mapAssetId: null,
      viewRect: null,
      gridSize: 5,
      gridOffsetX: 0,
      gridOffsetY: 0,
      gridVisible: true,
      tokens: [],
      drawings: [],
    };
    expect(PublicSceneSchema.safeParse(scene).success).toBe(true);
    for (const extra of [{ name: "Lair" }, { revision: 3 }, { total: 4 }]) {
      expect(PublicSceneSchema.safeParse({ ...scene, ...extra }).success).toBe(
        false,
      );
    }
  });

  test("a public event with a game master token is refused; the game master's is accepted", () => {
    const event = {
      type: "token.created",
      ...where,
      seq: 1,
      token: { ...publicToken, hidden: true, characterId: "c1" },
    };
    expect(PublicBoardEventSchema.safeParse(event).success).toBe(false);
    expect(GmBoardEventSchema.safeParse(event).success).toBe(true);
    expect(parse(event).ok).toBe(true);
  });

  test("scene.created exists only for the game master", () => {
    const event = {
      type: "scene.created",
      ...where,
      seq: 0,
      scene: {
        mapAssetId: null,
        gridSize: 5,
        gridOffsetX: 0,
        gridOffsetY: 0,
        gridVisible: true,
        tokens: [],
        drawings: [],
      },
    };
    expect(PublicBoardEventSchema.safeParse(event).success).toBe(false);
  });

  test("every event carries room, scene and a whole seq", () => {
    const removed = { type: "token.removed", ...where, seq: 2, tokenId: "t1" };
    expect(PublicBoardEventSchema.safeParse(removed).success).toBe(true);
    const { roomId: _r, ...withoutRoom } = removed;
    expect(PublicBoardEventSchema.safeParse(withoutRoom).success).toBe(false);
    expect(
      PublicBoardEventSchema.safeParse({ ...removed, seq: 1.5 }).success,
    ).toBe(false);
    expect(
      PublicBoardEventSchema.safeParse({ ...removed, seq: -1 }).success,
    ).toBe(false);
  });
});
