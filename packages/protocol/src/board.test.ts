import { describe, expect, test } from "bun:test";
import {
  BOARD_MAX_STROKE_POINTS,
  GmBoardEventSchema,
  PublicBoardEventSchema,
  PublicSceneSchema,
  PublicTokenSchema,
} from "./board";
import { parseIncomingMessage } from "./parse";

const where = { roomId: "room-1", sceneId: "scene-1" };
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
        ...where,
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        name: "Goblin",
        color: "#0f0",
        hidden: true,
      },
      { type: "token.move", ...where, tokenId: "t1", x: 3.5, y: -2 },
      { type: "token.update", ...where, tokenId: "t1", hidden: false },
      { type: "token.update", ...where, tokenId: "t1", characterId: null },
      { type: "token.remove", ...where, tokenId: "t1" },
      {
        type: "drawing.add",
        ...where,
        data: { kind: "circle", x: 1, y: 1, radius: 2 },
        color: "red",
        thickness: 1,
      },
      { type: "drawing.update", ...where, drawingId: "d1", hidden: true },
      { type: "drawing.remove", ...where, drawingId: "d1" },
      { type: "scene.update", ...where, gridSize: 10, mapAssetId: null },
    ];
    for (const intent of intents) {
      expect(parse(intent)).toEqual({ ok: true, message: intent as never });
    }
  });

  test("rejects unknown keys, empty updates and impossible numbers", () => {
    const bad = [
      // A move carries only the final position.
      { type: "token.move", ...where, tokenId: "t1", x: 1, y: 1, name: "x" },
      { type: "token.update", ...where, tokenId: "t1" },
      { type: "drawing.update", ...where, drawingId: "d1" },
      { type: "scene.update", ...where },
      // The scene name is not something the grid intent changes.
      { type: "scene.update", ...where, name: "Lair" },
      { type: "token.move", ...where, tokenId: "t1", x: 1e12, y: 0 },
      { type: "token.update", ...where, tokenId: "t1", width: 0 },
      { type: "token.update", ...where, tokenId: "t1", name: "   " },
      { type: "token.remove", roomId: "room-1", tokenId: "t1" },
      {
        type: "drawing.add",
        ...where,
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
        ...where,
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
        '{"type":"token.move","roomId":"r","sceneId":"s","tokenId":"t","x":1e999,"y":0}',
      ),
    ).toEqual({ ok: false, reason: "invalid_message" });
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
      gridSize: 5,
      gridOffsetX: 0,
      gridOffsetY: 0,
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
