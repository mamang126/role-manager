import { describe, expect, test } from "bun:test";
import {
  GmBoardEventSchema,
  PublicBoardEventSchema,
  type PublicBoardEvent,
} from "@role-manager/protocol";
import {
  INITIAL_AUDIENCE_SEQ,
  diffScene,
  projectScene,
  sceneCreated,
  sceneSnapshot,
  type AudienceSeq,
  type BoardDrawing,
  type BoardScene,
  type BoardToken,
} from "./board";

const shown = { shown: true };

function token(id: string, extra: Partial<BoardToken> = {}): BoardToken {
  return {
    id,
    x: 1,
    y: 2,
    width: 1,
    height: 1,
    name: `name of ${id}`,
    color: `color of ${id}`,
    hidden: false,
    characterId: null,
    assetId: null,
    ...extra,
  };
}

function drawing(id: string, extra: Partial<BoardDrawing> = {}): BoardDrawing {
  return {
    id,
    data: { kind: "line", from: [0, 0], to: [3, 4] },
    color: `color of ${id}`,
    thickness: 2,
    hidden: false,
    ...extra,
  };
}

function scene(extra: Partial<BoardScene> = {}): BoardScene {
  return {
    id: "scene-1",
    roomId: "room-1",
    name: "Secret ambush",
    mapAssetId: "map-1",
    viewRect: null,
    gridSize: 5,
    gridOffsetX: 0,
    gridOffsetY: 0,
    gridVisible: true,
    revision: 41,
    tokens: [],
    drawings: [],
    ...extra,
  };
}

/** The scene after one change: same scene, next revision. */
const next = (s: BoardScene, extra: Partial<BoardScene>): BoardScene => ({
  ...s,
  revision: s.revision + 1,
  ...extra,
});

const json = (value: unknown) => JSON.stringify(value);

function expectPublic(events: PublicBoardEvent[]) {
  for (const event of events) {
    expect(PublicBoardEventSchema.safeParse(event).success).toBe(true);
  }
}

describe("projectScene and sceneSnapshot", () => {
  test("the letter of a creature stays with the game master", () => {
    const ambush = scene({
      tokens: [
        token("goblin", { name: "Goblin (B)", monsterId: "guerrero-goblin" }),
        token("sign", { name: "Puerta (B)" }),
      ],
    });
    const master = projectScene(ambush, "gm");
    expect(master.tokens.map((t) => t.name)).toEqual([
      "Goblin (B)",
      "Puerta (B)",
    ]);
    expect(master.tokens[0]).toMatchObject({ monsterId: "guerrero-goblin" });
    const table = projectScene(ambush, "player");
    expect(table.tokens.map((t) => t.name)).toEqual(["Goblin", "Puerta (B)"]);
    expect(JSON.stringify(table)).not.toContain("guerrero-goblin");
  });

  const s = scene({
    tokens: [
      token("visible", { characterId: "char-1", assetId: "portrait-1" }),
      token("secret", { hidden: true, characterId: "char-2" }),
    ],
    drawings: [drawing("line"), drawing("trap", { hidden: true })],
  });

  test("the game master sees everything, hidden elements and revision included", () => {
    const view = projectScene(s, "gm");
    expect(view.tokens.map((t) => t.id)).toEqual(["visible", "secret"]);
    expect(view.tokens[1]).toMatchObject({
      hidden: true,
      characterId: "char-2",
    });
    expect(view.drawings.map((d) => d.id)).toEqual(["line", "trap"]);
    expect(view.revision).toBe(41);
    expect(view.name).toBe("Secret ambush");
    expect(
      GmBoardEventSchema.safeParse(sceneSnapshot(s, "gm", 3)).success,
    ).toBe(true);
  });

  for (const audience of ["player", "display"] as const) {
    test(`${audience}: only visible elements, without private fields`, () => {
      const snapshot = sceneSnapshot(s, audience, 7);
      expect(snapshot.seq).toBe(7);
      expect(snapshot.scene.tokens).toEqual([
        {
          id: "visible",
          x: 1,
          y: 2,
          width: 1,
          height: 1,
          name: "name of visible",
          color: "color of visible",
          assetId: "portrait-1",
        },
      ]);
      expect(snapshot.scene.drawings.map((d) => d.id)).toEqual(["line"]);
      const text = json(snapshot);
      for (const leak of [
        "secret",
        "trap",
        "char-1",
        "char-2",
        "Secret ambush",
        '"hidden"',
        '"characterId"',
        '"revision"',
        '"name":"Secret',
        "41",
      ]) {
        expect(text).not.toContain(leak);
      }
      expectPublic([snapshot]);
    });
  }

  test("extra columns of a database record are not copied", () => {
    const record = {
      ...scene(),
      position: 9,
      createdAt: 123456789,
      updatedAt: 987654321,
      tokens: [{ ...token("a"), createdAt: 111, updatedAt: 222, sceneId: "x" }],
      drawings: [{ ...drawing("d"), createdAt: 333, sceneId: "x" }],
    };
    for (const audience of ["gm", "player", "display"] as const) {
      const text = json(sceneSnapshot(record, audience, 0).scene);
      for (const key of ["position", "createdAt", "updatedAt", "sceneId"]) {
        expect(text).not.toContain(`"${key}"`);
      }
    }
  });

  test("public lists follow id order, not creation order", () => {
    const s2 = scene({ tokens: [token("b"), token("c"), token("a")] });
    expect(
      sceneSnapshot(s2, "player", 0).scene.tokens.map((t) => t.id),
    ).toEqual(["a", "b", "c"]);
    expect(projectScene(s2, "gm").tokens.map((t) => t.id)).toEqual([
      "b",
      "c",
      "a",
    ]);
  });
});

describe("sceneCreated", () => {
  test("only the game master hears of a new scene, at seq 0", () => {
    const change = sceneCreated(scene({ tokens: [token("a")] }));
    expect(change.messages.player).toEqual([]);
    expect(change.messages.display).toEqual([]);
    expect(change.messages.gm).toHaveLength(1);
    expect(change.messages.gm[0]).toMatchObject({
      type: "scene.created",
      seq: 0,
    });
    expect(GmBoardEventSchema.safeParse(change.messages.gm[0]).success).toBe(
      true,
    );
    expect(change.seq).toEqual(INITIAL_AUDIENCE_SEQ);
  });
});

describe("diffScene", () => {
  const seq: AudienceSeq = { gm: 10, player: 4, display: 6 };

  test("hiding a visible token removes it for the table and updates it for the game master", () => {
    const before = scene({ tokens: [token("a"), token("b")] });
    const after = next(before, {
      tokens: [token("a", { hidden: true }), token("b")],
    });
    const change = diffScene(before, after, seq, shown);
    for (const audience of ["player", "display"] as const) {
      expect(change.messages[audience]).toEqual([
        {
          type: "token.removed",
          roomId: "room-1",
          sceneId: "scene-1",
          seq: seq[audience] + 1,
          tokenId: "a",
        },
      ]);
    }
    expect(change.messages.gm).toHaveLength(1);
    expect(change.messages.gm[0]).toMatchObject({
      type: "token.updated",
      seq: 11,
      token: { id: "a", hidden: true },
    });
    expect(change.seq).toEqual({ gm: 11, player: 5, display: 7 });
  });

  test("hiding and renaming at once sends the removal only, never the new name", () => {
    const before = scene({ tokens: [token("a")] });
    const after = next(before, {
      tokens: [token("a", { hidden: true, name: "Lich in disguise" })],
    });
    const change = diffScene(before, after, seq, shown);
    expect(change.messages.player.map((m) => m.type)).toEqual([
      "token.removed",
    ]);
    expect(json(change.messages.player)).not.toContain("Lich");
  });

  test("showing a hidden token creates it whole, never as an update", () => {
    const before = scene({ tokens: [token("a", { hidden: true })] });
    const after = next(before, { tokens: [token("a")] });
    const change = diffScene(before, after, seq, shown);
    expect(change.messages.player).toEqual([
      {
        type: "token.created",
        roomId: "room-1",
        sceneId: "scene-1",
        seq: 5,
        token: {
          id: "a",
          x: 1,
          y: 2,
          width: 1,
          height: 1,
          name: "name of a",
          color: "color of a",
          assetId: null,
        },
      },
    ]);
    expectPublic(change.messages.player);
  });

  test("a revealed token looks like one created at that moment", () => {
    const base = scene({ tokens: [token("z")] });
    // History 1: "m" was hidden from the start, then "y" was added, then "m" was shown.
    const h1a = next(base, {
      tokens: [token("m", { hidden: true }), token("z")],
    });
    const h1b = next(h1a, {
      tokens: [token("m", { hidden: true }), token("z"), token("y")],
    });
    const h1c = next(h1b, { tokens: [token("m"), token("z"), token("y")] });
    // History 2: "y" was added, then "m" was created visible.
    const h2a = next(base, { tokens: [token("z"), token("y")] });
    const h2b = next(h2a, { tokens: [token("z"), token("y"), token("m")] });

    let s1 = INITIAL_AUDIENCE_SEQ;
    const out1: unknown[] = [];
    for (const [b, a] of [
      [base, h1a],
      [h1a, h1b],
      [h1b, h1c],
    ] as const) {
      const change = diffScene(b, a, s1, shown);
      out1.push(...change.messages.player);
      s1 = change.seq;
    }
    let s2 = INITIAL_AUDIENCE_SEQ;
    const out2: unknown[] = [];
    for (const [b, a] of [
      [base, h2a],
      [h2a, h2b],
    ] as const) {
      const change = diffScene(b, a, s2, shown);
      out2.push(...change.messages.player);
      s2 = change.seq;
    }
    expect(json(out1)).toBe(json(out2));
    expect(json(sceneSnapshot(h1c, "player", s1.player))).toBe(
      json(sceneSnapshot(h2b, "player", s2.player)),
    );
  });

  test("changing a visible token sends the whole token as an update", () => {
    const before = scene({ tokens: [token("a")] });
    const after = next(before, { tokens: [token("a", { x: 9, y: 8 })] });
    const change = diffScene(before, after, seq, shown);
    expect(change.messages.player).toHaveLength(1);
    expect(change.messages.player[0]).toMatchObject({
      type: "token.updated",
      token: { id: "a", x: 9, y: 8 },
    });
    expectPublic(change.messages.player);
  });

  test("changing a hidden token sends nothing to the table and moves no counter", () => {
    const before = scene({ tokens: [token("a", { hidden: true })] });
    const after = next(before, {
      tokens: [token("a", { hidden: true, x: 50, name: "Dragon" })],
    });
    const change = diffScene(before, after, seq, shown);
    expect(change.messages.player).toEqual([]);
    expect(change.messages.display).toEqual([]);
    expect(change.messages.gm).toHaveLength(1);
    expect(change.seq).toEqual({ gm: 11, player: 4, display: 6 });
  });

  test("adding a hidden token sends nothing to the table", () => {
    const before = scene();
    const after = next(before, { tokens: [token("ghost", { hidden: true })] });
    const change = diffScene(before, after, seq, shown);
    expect(change.messages.player).toEqual([]);
    expect(change.messages.gm[0]).toMatchObject({ type: "token.created" });
  });

  test("removing a hidden token the table never saw sends nothing, not even its id", () => {
    const before = scene({ tokens: [token("ghost", { hidden: true })] });
    const after = next(before, { tokens: [] });
    const change = diffScene(before, after, seq, shown);
    expect(change.messages.player).toEqual([]);
    expect(json(change.messages.display)).not.toContain("ghost");
    expect(change.messages.gm[0]).toMatchObject({
      type: "token.removed",
      tokenId: "ghost",
    });
  });

  test("a change only the game master can see (character link) sends nothing to the table", () => {
    const before = scene({ tokens: [token("a", { characterId: "char-1" })] });
    const after = next(before, {
      tokens: [token("a", { characterId: "char-2" })],
    });
    const change = diffScene(before, after, seq, shown);
    expect(change.messages.player).toEqual([]);
    expect(change.seq.player).toBe(seq.player);
    expect(change.messages.gm[0]).toMatchObject({
      token: { characterId: "char-2" },
    });
  });

  test("the character link never reaches the table, even on a visible token", () => {
    const before = scene();
    const after = next(before, {
      tokens: [token("hero", { characterId: "char-hero" })],
    });
    const change = diffScene(before, after, seq, shown);
    expect(change.messages.player).toHaveLength(1);
    expect(json(change.messages.player)).not.toContain("char-hero");
    expectPublic(change.messages.player);
  });

  test("renaming the scene reaches only the game master; the grid reaches everyone without the name", () => {
    const before = scene();
    const renamed = next(before, { name: "Boss lair" });
    const change = diffScene(before, renamed, seq, shown);
    expect(change.messages.player).toEqual([]);
    expect(change.messages.gm[0]).toMatchObject({
      type: "scene.updated",
      scene: { name: "Boss lair" },
    });

    const regridded = next(renamed, { gridSize: 10 });
    const grid = diffScene(renamed, regridded, change.seq, shown);
    expect(grid.messages.player).toEqual([
      {
        type: "scene.updated",
        roomId: "room-1",
        sceneId: "scene-1",
        seq: 5,
        scene: {
          mapAssetId: "map-1",
          viewRect: null,
          gridSize: 10,
          gridOffsetX: 0,
          gridOffsetY: 0,
          gridVisible: true,
        },
      },
    ]);
    expectPublic(grid.messages.player);
  });

  test("a hidden change between two visible ones leaves no gap in the table's numbering", () => {
    const s0 = scene({ tokens: [token("a"), token("h", { hidden: true })] });
    const s1 = next(s0, { tokens: [token("a", { x: 5 }), s0.tokens[1]!] });
    const s2 = next(s1, {
      tokens: [s1.tokens[0]!, token("h", { hidden: true, x: 7 })],
    });
    const s3 = next(s2, { tokens: [token("a", { x: 6 }), s2.tokens[1]!] });
    let counters = INITIAL_AUDIENCE_SEQ;
    const player: number[] = [];
    const gm: number[] = [];
    for (const [b, a] of [
      [s0, s1],
      [s1, s2],
      [s2, s3],
    ] as const) {
      const change = diffScene(b, a, counters, shown);
      player.push(...change.messages.player.map((m) => m.seq));
      gm.push(...change.messages.gm.map((m) => m.seq));
      counters = change.seq;
    }
    expect(player).toEqual([1, 2]);
    expect(gm).toEqual([1, 2, 3]);
  });

  test("how many hidden elements there are does not change anything the table gets", () => {
    const visible = { tokens: [token("a")], drawings: [drawing("d")] };
    const clean = scene(visible);
    const crowded = scene({
      revision: 900,
      tokens: [
        token("h1", { hidden: true }),
        token("a"),
        token("h2", { hidden: true }),
        token("h3", { hidden: true }),
      ],
      drawings: [
        drawing("t1", { hidden: true }),
        drawing("d"),
        drawing("t2", { hidden: true }),
      ],
    });
    for (const audience of ["player", "display"] as const) {
      expect(json(sceneSnapshot(crowded, audience, 3))).toBe(
        json(sceneSnapshot(clean, audience, 3)),
      );
    }
    const move = (s: BoardScene) =>
      diffScene(
        s,
        next(s, {
          tokens: s.tokens.map((t) => (t.id === "a" ? { ...t, x: 20 } : t)),
        }),
        seq,
        shown,
      );
    const a = move(clean);
    const b = move(crowded);
    expect(json(b.messages.player)).toBe(json(a.messages.player));
    expect(json(b.messages.display)).toBe(json(a.messages.display));
    expect(b.seq.player).toBe(a.seq.player);
    expect(b.seq.display).toBe(a.seq.display);
  });

  test("hidden changes in between, in any order, do not change the table's stream", () => {
    const start = scene({ tokens: [token("a"), token("h", { hidden: true })] });
    const moveA = (s: BoardScene, x: number) =>
      next(s, {
        tokens: s.tokens.map((t) => (t.id === "a" ? { ...t, x } : t)),
      });
    const touchH = (s: BoardScene, changes: Partial<BoardToken>) =>
      next(s, {
        tokens: s.tokens.map((t) => (t.id === "h" ? { ...t, ...changes } : t)),
      });
    const addHidden = (s: BoardScene) =>
      next(s, { tokens: [...s.tokens, token("h2", { hidden: true })] });
    const rename = (s: BoardScene) => next(s, { name: "Other name" });

    const play = (steps: ((s: BoardScene) => BoardScene)[]) => {
      let s = start;
      let counters = INITIAL_AUDIENCE_SEQ;
      const out: unknown[] = [];
      for (const step of steps) {
        const after = step(s);
        const change = diffScene(s, after, counters, shown);
        out.push(...change.messages.player, ...change.messages.display);
        counters = change.seq;
        s = after;
      }
      return { out: json(out), player: counters.player };
    };

    const plain = play([(s) => moveA(s, 5), (s) => moveA(s, 6)]);
    const busy1 = play([
      (s) => touchH(s, { x: 40 }),
      (s) => moveA(s, 5),
      addHidden,
      (s) => touchH(s, { name: "Dragon" }),
      rename,
      (s) => moveA(s, 6),
    ]);
    const busy2 = play([
      rename,
      (s) => moveA(s, 5),
      (s) => touchH(s, { name: "Dragon" }),
      (s) => touchH(s, { x: 40 }),
      addHidden,
      (s) => moveA(s, 6),
      (s) => touchH(s, { color: "black" }),
    ]);
    expect(busy1).toEqual(plain);
    expect(busy2).toEqual(plain);
    expect(plain.player).toBe(2);
  });

  test("drawings follow the same rules", () => {
    const d0 = scene({
      drawings: [drawing("d"), drawing("t", { hidden: true })],
    });
    const hide = diffScene(
      d0,
      next(d0, { drawings: [drawing("d", { hidden: true }), d0.drawings[1]!] }),
      seq,
      shown,
    );
    expect(hide.messages.player).toMatchObject([
      { type: "drawing.removed", drawingId: "d" },
    ]);
    const show = diffScene(
      d0,
      next(d0, { drawings: [d0.drawings[0]!, drawing("t")] }),
      seq,
      shown,
    );
    expect(show.messages.player).toMatchObject([
      { type: "drawing.created", drawing: { id: "t" } },
    ]);
    const change = diffScene(
      d0,
      next(d0, { drawings: [drawing("d", { thickness: 5 }), d0.drawings[1]!] }),
      seq,
      shown,
    );
    expect(change.messages.player).toMatchObject([
      { type: "drawing.updated", drawing: { id: "d", thickness: 5 } },
    ]);
    const hiddenChange = diffScene(
      d0,
      next(d0, {
        drawings: [d0.drawings[0]!, drawing("t", { hidden: true, color: "x" })],
      }),
      seq,
      shown,
    );
    expect(hiddenChange.messages.player).toEqual([]);
    const removeHidden = diffScene(
      d0,
      next(d0, { drawings: [d0.drawings[0]!] }),
      seq,
      shown,
    );
    expect(removeHidden.messages.player).toEqual([]);
    for (const c of [hide, show, change]) expectPublic(c.messages.player);
  });

  test("the zone the screen shows reaches the table as a public field, only while the scene is shown", () => {
    const before = scene();
    const rect = { x: 10, y: 20, width: 300, height: 200 };
    const after = next(before, { viewRect: rect });
    const shownChange = diffScene(before, after, seq, shown);
    for (const events of [
      shownChange.messages.player,
      shownChange.messages.display,
    ]) {
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        type: "scene.updated",
        scene: { viewRect: rect },
      });
      expectPublic(events);
    }
    // Taking it away goes back to the whole map.
    const cleared = diffScene(
      after,
      next(after, { viewRect: null }),
      seq,
      shown,
    );
    expect(cleared.messages.display[0]).toMatchObject({
      scene: { viewRect: null },
    });
    // A scene on the table is the only one whose zone is told.
    const hidden = diffScene(before, after, seq, { shown: false });
    expect(hidden.messages.player).toEqual([]);
    expect(hidden.messages.display).toEqual([]);
    expect(hidden.seq.display).toBe(seq.display);
    expect(hidden.messages.gm).toHaveLength(1);
    // And the public snapshot holds the zone as a copy.
    expect(projectScene(after, "player").viewRect).toEqual(rect);
    expect(projectScene(after, "player").viewRect).not.toBe(rect);
  });

  test("a scene that is not shown sends nothing to the table and keeps its counters", () => {
    const before = scene({ tokens: [token("a")] });
    const after = next(before, { tokens: [token("a", { x: 3 })] });
    const change = diffScene(before, after, seq, { shown: false });
    expect(change.messages.player).toEqual([]);
    expect(change.messages.display).toEqual([]);
    expect(change.messages.gm).toHaveLength(1);
    expect(change.seq).toEqual({ gm: 11, player: 4, display: 6 });
  });

  test("player and display count separately", () => {
    const before = scene();
    const after = next(before, { tokens: [token("a")] });
    const change = diffScene(before, after, seq, shown);
    expect(change.messages.player[0]?.seq).toBe(5);
    expect(change.messages.display[0]?.seq).toBe(7);
  });

  test("refuses to compare two different scenes", () => {
    expect(() =>
      diffScene(scene(), scene({ id: "scene-2" }), seq, shown),
    ).toThrow();
  });
});
