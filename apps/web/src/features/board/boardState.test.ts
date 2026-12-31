import { describe, expect, test } from "bun:test";
import type { ProtocolMessage } from "@role-manager/protocol";
import {
  EMPTY_BOARD,
  applyBoardMessage,
  selectScene,
  type BoardState,
} from "./boardState";

const roomId = "room-1";
const sceneId = "scene-1";
const fields = {
  mapAssetId: null,
  viewRect: null,
  gridSize: 70,
  gridOffsetX: 0,
  gridOffsetY: 0,
  gridVisible: true,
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
          gridVisible: true,
        },
      }),
    );
    expect(state.scene).toMatchObject({
      mapAssetId: "asset-1",
      gridSize: 100,
      gridOffsetX: 5,
      gridOffsetY: 6,
      gridVisible: true,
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

describe("the list of scenes", () => {
  const gmScene = (id: string, name: string) => ({
    ...fields,
    name,
    revision: 1,
    tokens: [],
    drawings: [],
    id,
  });
  const list = (...ids: string[]) =>
    msg({
      type: "scene.list",
      roomId,
      scenes: ids.map((id) => ({ id, name: `Escena ${id}` })),
    });
  const gmSnapshot = (id: string, seq = 0) =>
    msg({
      type: "scene.snapshot",
      roomId,
      sceneId: id,
      seq,
      scene: (({ id: _id, ...rest }) => rest)(gmScene(id, `Escena ${id}`)),
    });
  const apply = (state: BoardState, ...messages: ProtocolMessage[]) =>
    messages.reduce((s, m) => applyBoardMessage(s, m).state, state);

  test("the list, a created scene and a new order keep the game master's list", () => {
    let state = apply(EMPTY_BOARD, list("a", "b"));
    expect(state.scenes.map((s) => s.id)).toEqual(["a", "b"]);
    state = apply(
      state,
      msg({
        type: "scene.created",
        roomId,
        sceneId: "c",
        seq: 0,
        scene: { ...gmScene("c", "Nueva"), id: undefined },
      }),
    );
    expect(state.scenes.map((s) => s.name)).toEqual([
      "Escena a",
      "Escena b",
      "Nueva",
    ]);
    // The same event twice adds nothing.
    const again = applyBoardMessage(
      state,
      msg({
        type: "scene.created",
        roomId,
        sceneId: "c",
        seq: 0,
        scene: { ...gmScene("c", "Nueva"), id: undefined },
      }),
    );
    expect(again.state).toBe(state);
    state = apply(
      state,
      msg({ type: "scene.reordered", roomId, sceneIds: ["c", "a", "b"] }),
    );
    expect(state.scenes.map((s) => s.id)).toEqual(["c", "a", "b"]);
  });

  test("an order that does not match our list asks for the real one", () => {
    const state = apply(EMPTY_BOARD, list("a", "b"));
    const update = applyBoardMessage(
      state,
      msg({ type: "scene.reordered", roomId, sceneIds: ["a", "b", "z"] }),
    );
    expect(update.resync).toBe(true);
    expect(update.state).toBe(state);
  });

  test("the scene being prepared is not pulled away by the snapshot of another", () => {
    let state = apply(EMPTY_BOARD, list("a", "b"), gmSnapshot("a"));
    expect(state.selectedSceneId).toBe("a");
    state = selectScene(state, "b");
    expect(state.scene).toBeNull();
    // The snapshot of "a" (changed by another game master) is ignored; that of "b" lands.
    expect(applyBoardMessage(state, gmSnapshot("a")).state).toBe(state);
    state = apply(state, gmSnapshot("b"));
    expect(state.scene?.sceneId).toBe("b");
    expect(state.selectedSceneId).toBe("b");
  });

  test("a display takes any snapshot and never selects", () => {
    const state = apply(loaded(3));
    expect(state.selectedSceneId).toBeNull();
    const next = applyBoardMessage(
      state,
      msg({
        type: "scene.snapshot",
        roomId,
        sceneId: "scene-9",
        seq: 0,
        scene: { ...fields, tokens: [], drawings: [] },
      }),
    ).state;
    expect(next.scene?.sceneId).toBe("scene-9");
    expect(next.selectedSceneId).toBeNull();
  });

  test("deleting the selected scene moves to the one on the table, else the first, and asks for it", () => {
    let state = apply(
      EMPTY_BOARD,
      list("a", "b", "c"),
      msg({ type: "scene.shown", roomId, sceneId: "c" }),
      gmSnapshot("c"),
    );
    state = selectScene(state, "a");
    const removed = applyBoardMessage(
      state,
      msg({ type: "scene.removed", roomId, sceneId: "a" }),
    );
    expect(removed.state.scenes.map((s) => s.id)).toEqual(["b", "c"]);
    expect(removed.state.selectedSceneId).toBe("c");
    expect(removed.state.scene).toBeNull();
    expect(removed.resync).toBe(true);

    // The one on the table goes: nothing on the table, and the first is prepared.
    const shownGone = applyBoardMessage(
      removed.state,
      msg({ type: "scene.removed", roomId, sceneId: "c" }),
    );
    expect(shownGone.state.shownSceneId).toBeNull();
    expect(shownGone.state.selectedSceneId).toBe("b");

    const last = applyBoardMessage(
      shownGone.state,
      msg({ type: "scene.removed", roomId, sceneId: "b" }),
    );
    expect(last.state.scenes).toEqual([]);
    expect(last.state.selectedSceneId).toBeNull();
    expect(last.resync).toBe(false);
  });

  test("with nothing on the table and nothing chosen, the first scene is prepared", () => {
    const update = applyBoardMessage(
      apply(EMPTY_BOARD, list("a", "b")),
      msg({ type: "scene.shown", roomId, sceneId: null }),
    );
    expect(update.state.selectedSceneId).toBe("a");
    expect(update.resync).toBe(true);
    // With a scene on the table, its snapshot decides.
    const shown = applyBoardMessage(
      apply(EMPTY_BOARD, list("a", "b")),
      msg({ type: "scene.shown", roomId, sceneId: "b" }),
    );
    expect(shown.state.selectedSceneId).toBeNull();
    expect(shown.resync).toBe(false);
  });
});

describe("the zone the screen shows", () => {
  const zone = { x: 10, y: 20, width: 300, height: 200 };

  test("a snapshot carries it and a scene.updated changes it, back to the whole map too", () => {
    let state = applyBoardMessage(
      EMPTY_BOARD,
      snapshot(3, { viewRect: zone }),
    ).state;
    expect(state.scene?.viewRect).toEqual(zone);
    const update = (seq: number, viewRect: unknown) =>
      msg({
        type: "scene.updated",
        roomId,
        sceneId,
        seq,
        scene: { ...fields, viewRect },
      });
    state = applyBoardMessage(state, update(4, null)).state;
    expect(state.scene?.viewRect).toBeNull();
    const other = { ...zone, x: 0 };
    state = applyBoardMessage(state, update(5, other)).state;
    expect(state.scene).toMatchObject({ seq: 5, viewRect: other });
  });
});
