import { describe, expect, test } from "bun:test";
import type { ProtocolMessage } from "@role-manager/protocol";
import { EMPTY_BOARD, applyBoardMessage, type BoardState } from "./boardState";

const roomId = "room-1";
const sceneId = "scene-1";
const fields = {
  mapAssetId: null,
  gridSize: 70,
  gridOffsetX: 0,
  gridOffsetY: 0,
};
const token = (id: string, x = 0) => ({
  id,
  x,
  y: 0,
  width: 70,
  height: 70,
  name: id,
  color: "#336699",
  assetId: null,
});
const stroke = (id: string) => ({
  id,
  data: {
    kind: "stroke" as const,
    points: [
      [0, 0],
      [10, 10],
    ] as [number, number][],
  },
  color: "#000000",
  thickness: 4,
});

const msg = (value: unknown) => value as ProtocolMessage;

function snapshot(seq = 3, extra: object = {}): ProtocolMessage {
  return msg({
    type: "scene.snapshot",
    roomId,
    sceneId,
    seq,
    scene: {
      ...fields,
      tokens: [token("a"), token("b")],
      drawings: [stroke("d1")],
      ...extra,
    },
  });
}

function loaded(seq = 3): BoardState {
  return applyBoardMessage(EMPTY_BOARD, snapshot(seq)).state;
}

describe("applyBoardMessage", () => {
  test("a snapshot replaces the scene and sets the counter", () => {
    const first = loaded(3);
    expect(first.scene?.seq).toBe(3);
    expect(first.scene?.tokens).toHaveLength(2);
    const other = applyBoardMessage(
      first,
      msg({
        type: "scene.snapshot",
        roomId,
        sceneId: "scene-2",
        seq: 0,
        scene: { ...fields, tokens: [], drawings: [] },
      }),
    );
    expect(other.state.scene?.sceneId).toBe("scene-2");
    expect(other.state.scene?.tokens).toEqual([]);
    expect(other.resync).toBe(false);
  });

  test("the game master snapshot keeps name and revision; the public one has none", () => {
    const gm = applyBoardMessage(
      EMPTY_BOARD,
      snapshot(0, { name: "Cueva", revision: 7 }),
    );
    expect(gm.state.scene?.name).toBe("Cueva");
    expect(gm.state.scene?.revision).toBe(7);
    expect(loaded().scene?.revision).toBeUndefined();
  });

  test("a created token is added and the counter moves", () => {
    const { state, resync } = applyBoardMessage(
      loaded(3),
      msg({
        type: "token.created",
        roomId,
        sceneId,
        seq: 4,
        token: token("c"),
      }),
    );
    expect(resync).toBe(false);
    expect(state.scene?.seq).toBe(4);
    expect(state.scene?.tokens.map((t) => t.id)).toEqual(["a", "b", "c"]);
  });

  test("an updated token is replaced and the others keep their identity", () => {
    const before = loaded(3);
    const { state } = applyBoardMessage(
      before,
      msg({
        type: "token.updated",
        roomId,
        sceneId,
        seq: 4,
        token: token("a", 140),
      }),
    );
    expect(state.scene?.tokens[0]?.x).toBe(140);
    expect(state.scene?.tokens[1]).toBe(before.scene?.tokens[1]);
  });

  test("a removed token and a removed drawing disappear", () => {
    const afterToken = applyBoardMessage(
      loaded(3),
      msg({ type: "token.removed", roomId, sceneId, seq: 4, tokenId: "a" }),
    ).state;
    expect(afterToken.scene?.tokens.map((t) => t.id)).toEqual(["b"]);
    const afterDrawing = applyBoardMessage(
      afterToken,
      msg({
        type: "drawing.removed",
        roomId,
        sceneId,
        seq: 5,
        drawingId: "d1",
      }),
    ).state;
    expect(afterDrawing.scene?.drawings).toEqual([]);
  });

  test("a revealed token arrives as created and a hidden one as removed", () => {
    const revealed = applyBoardMessage(
      loaded(3),
      msg({
        type: "token.created",
        roomId,
        sceneId,
        seq: 4,
        token: token("h"),
      }),
    ).state;
    expect(revealed.scene?.tokens.some((t) => t.id === "h")).toBe(true);
    const hidden = applyBoardMessage(
      revealed,
      msg({ type: "token.removed", roomId, sceneId, seq: 5, tokenId: "h" }),
    ).state;
    expect(hidden.scene?.tokens.some((t) => t.id === "h")).toBe(false);
  });

  test("a scene update changes map and grid", () => {
    const { state } = applyBoardMessage(
      loaded(3),
      msg({
        type: "scene.updated",
        roomId,
        sceneId,
        seq: 4,
        scene: {
          mapAssetId: "asset-1",
          gridSize: 100,
          gridOffsetX: 5,
          gridOffsetY: 6,
        },
      }),
    );
    expect(state.scene).toMatchObject({
      mapAssetId: "asset-1",
      gridSize: 100,
      gridOffsetX: 5,
      gridOffsetY: 6,
    });
    expect(state.scene?.tokens).toHaveLength(2);
  });

  test("a gap in the numbering asks for the whole scene and changes nothing", () => {
    const before = loaded(3);
    const result = applyBoardMessage(
      before,
      msg({
        type: "token.created",
        roomId,
        sceneId,
        seq: 6,
        token: token("c"),
      }),
    );
    expect(result.resync).toBe(true);
    expect(result.state).toBe(before);
  });

  test("a repeated or older number is dropped", () => {
    const before = loaded(3);
    const result = applyBoardMessage(
      before,
      msg({
        type: "token.created",
        roomId,
        sceneId,
        seq: 3,
        token: token("c"),
      }),
    );
    expect(result).toEqual({ state: before, resync: false });
  });

  test("a numbered event with no scene yet asks for it", () => {
    const result = applyBoardMessage(
      EMPTY_BOARD,
      msg({ type: "token.removed", roomId, sceneId, seq: 1, tokenId: "a" }),
    );
    expect(result.resync).toBe(true);
  });

  test("an event for another scene is ignored", () => {
    const before = loaded(3);
    const result = applyBoardMessage(
      before,
      msg({
        type: "token.removed",
        roomId,
        sceneId: "other",
        seq: 99,
        tokenId: "a",
      }),
    );
    expect(result).toEqual({ state: before, resync: false });
  });

  test("a drag moves the token without touching the counter", () => {
    const { state } = applyBoardMessage(
      loaded(3),
      msg({
        type: "token.dragged",
        roomId,
        sceneId,
        tokenId: "b",
        x: 50,
        y: 60,
      }),
    );
    expect(state.scene?.tokens[1]).toMatchObject({ x: 50, y: 60 });
    expect(state.scene?.seq).toBe(3);
  });

  test("board.empty clears the scene", () => {
    const { state } = applyBoardMessage(
      loaded(3),
      msg({ type: "board.empty", roomId }),
    );
    expect(state.scene).toBeNull();
  });

  test("scene.shown is remembered, and accepted updates the revision", () => {
    const gm = applyBoardMessage(
      EMPTY_BOARD,
      snapshot(0, { name: "Cueva", revision: 7 }),
    ).state;
    const shown = applyBoardMessage(
      gm,
      msg({ type: "scene.shown", roomId, sceneId }),
    ).state;
    expect(shown.shownSceneId).toBe(sceneId);
    const accepted = applyBoardMessage(
      shown,
      msg({
        type: "board.accepted",
        roomId,
        sceneId,
        requestId: "r1",
        revision: 8,
      }),
    ).state;
    expect(accepted.scene?.revision).toBe(8);
  });

  test("a conflict asks for the scene again; other rejections do not", () => {
    const state = loaded(3);
    const rejected = (reason: string) =>
      applyBoardMessage(
        state,
        msg({
          type: "board.rejected",
          roomId,
          sceneId,
          requestId: "r",
          reason,
        }),
      );
    expect(rejected("conflict").resync).toBe(true);
    expect(rejected("limit").resync).toBe(false);
  });

  test("an unknown type is ignored", () => {
    const before = loaded(3);
    const result = applyBoardMessage(before, msg({ type: "banana", seq: 4 }));
    expect(result).toEqual({ state: before, resync: false });
    expect(applyBoardMessage(before, msg({ type: "pong" })).state).toBe(before);
  });
});
