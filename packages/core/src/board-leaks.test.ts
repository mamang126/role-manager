import { describe, expect, test } from "bun:test";
import type { PublicBoardEvent } from "@role-manager/protocol";
import {
  checkPublicMessage,
  newReport,
  realBoard,
  runBattery,
  type BoardImpl,
} from "./testing/board-battery";
import { publicScene, type BoardChange, type BoardScene } from "./board";

/*
 * Property battery: random game master sequences with a fixed seed. Every public message
 * is checked as whole JSON. The negative tests feed the same battery implementations with
 * a deliberate leak and require it to notice; nothing here is left failing.
 */

const FULL = { seed: 20261230, sequences: 1000, length: 30 };
/** Smaller run for the leaky variants: enough to hit every case several times. */
const SMALL = { seed: 4242, sequences: 150, length: 30 };

describe("leak battery", () => {
  test(
    "1000 sequences of 30 actions: no data, id, count or numbering gap reaches the table",
    () => {
      const result = runBattery(realBoard, FULL);
      if (result.violations > 0) console.error(result.examples);
      expect(result.byKind).toEqual({});
      expect(result.violations).toBe(0);

      const { stats } = result;
      expect(stats.sequences).toBe(1000);
      // Base and variant runs: at least 2 × 1000 × 30 steps.
      expect(stats.steps).toBeGreaterThanOrEqual(60_000);
      // Not a pass by chance: many messages the table never got, and every case covered.
      expect(stats.hiddenMessages).toBeGreaterThan(20_000);
      expect(stats.publicMessages).toBeGreaterThan(20_000);
      for (const [kind, count] of Object.entries(stats.transitions)) {
        expect({ kind, enough: count >= 500 }).toEqual({ kind, enough: true });
      }
      console.info(
        `board battery: ${stats.steps} steps, ${stats.gmMessages} game master messages, ` +
          `${stats.hiddenMessages} of them hidden from the table, ` +
          `${stats.publicMessages} public messages`,
        stats.transitions,
      );
    },
    { timeout: 120_000 },
  );
});

/** Wraps the real diff and lets a test spoil its output. */
function leaky(
  spoil: (change: BoardChange, before: BoardScene, after: BoardScene) => void,
  snapshot: BoardImpl["snapshot"] = realBoard.snapshot,
): BoardImpl {
  return {
    diff(before, after, seq, options) {
      const change = realBoard.diff(before, after, seq, options);
      spoil(change, before, after);
      return change;
    },
    snapshot,
  };
}

/** Appends an event for player and display with the next number. */
function pushPublic(
  change: BoardChange,
  make: (seq: number) => PublicBoardEvent,
) {
  for (const audience of ["player", "display"] as const) {
    const n = change.seq[audience] + 1;
    change.messages[audience].push(make(n));
    change.seq = { ...change.seq, [audience]: n };
  }
}

describe("the battery catches deliberate leaks", () => {
  test("the id of a hidden token in a removal", () => {
    const impl = leaky((change, before, after) => {
      for (const t of before.tokens) {
        if (t.hidden && !after.tokens.some((a) => a.id === t.id)) {
          pushPublic(change, (seq) => ({
            type: "token.removed",
            roomId: after.roomId,
            sceneId: after.id,
            seq,
            tokenId: t.id,
          }));
        }
      }
    });
    const result = runBattery(impl, SMALL);
    expect(result.byKind.secret ?? 0).toBeGreaterThan(0);
  });

  test("a counter that moves on a hidden change", () => {
    const impl = leaky((change) => {
      if (
        change.messages.gm.length > 0 &&
        change.messages.player.length === 0
      ) {
        change.seq = { ...change.seq, player: change.seq.player + 1 };
      }
    });
    const result = runBattery(impl, SMALL);
    expect(result.byKind.gap ?? 0).toBeGreaterThan(0);
  });

  test("the character link kept on public tokens", () => {
    const impl = leaky((change, _before, after) => {
      for (const event of change.messages.player) {
        if (event.type === "token.created" || event.type === "token.updated") {
          const source = after.tokens.find((t) => t.id === event.token.id);
          Object.assign(event.token, { characterId: source?.characterId });
        }
      }
    });
    const result = runBattery(impl, SMALL);
    expect(result.byKind.schema ?? 0).toBeGreaterThan(0);
    expect(result.byKind["forbidden-key"] ?? 0).toBeGreaterThan(0);
  });

  test("a reveal sent as an update", () => {
    const impl = leaky((change, before) => {
      for (const audience of ["player", "display"] as const) {
        change.messages[audience] = change.messages[audience].map((event) =>
          event.type === "token.created" &&
          before.tokens.some((t) => t.id === event.token.id)
            ? { ...event, type: "token.updated" }
            : event,
        );
      }
    });
    const result = runBattery(impl, SMALL);
    expect(result.byKind["unknown-id"] ?? 0).toBeGreaterThan(0);
  });

  test("a snapshot in creation order", () => {
    const impl = leaky(
      () => {},
      (scene, _audience, seq) => {
        const view = publicScene(scene);
        const order = (ids: readonly { id: string }[]) =>
          new Map(ids.map((e, i) => [e.id, i]));
        const tokens = order(scene.tokens);
        const drawings = order(scene.drawings);
        return {
          type: "scene.snapshot",
          roomId: scene.roomId,
          sceneId: scene.id,
          seq,
          scene: {
            ...view,
            tokens: [...view.tokens].sort(
              (a, b) => tokens.get(a.id)! - tokens.get(b.id)!,
            ),
            drawings: [...view.drawings].sort(
              (a, b) => drawings.get(a.id)! - drawings.get(b.id)!,
            ),
          },
        };
      },
    );
    const result = runBattery(impl, SMALL);
    expect(result.byKind["same-story"] ?? 0).toBeGreaterThan(0);
  });

  test("a private change echoed as an empty public update", () => {
    // Valid shape, no sentinel, correct numbering, client state still right: only the
    // metamorphic checks can see that the table learned "something changed".
    const impl = leaky((change, _before, after) => {
      if (change.messages.player.length > 0) return;
      for (const event of change.messages.gm) {
        if (event.type !== "token.updated" || event.token.hidden) continue;
        const token = publicScene(after).tokens.find(
          (t) => t.id === event.token.id,
        );
        if (!token) continue;
        pushPublic(change, (seq) => ({
          type: "token.updated",
          roomId: after.roomId,
          sceneId: after.id,
          seq,
          token,
        }));
      }
    });
    const result = runBattery(impl, SMALL);
    expect(result.byKind.interference ?? 0).toBeGreaterThan(0);
    expect(result.byKind["same-story"] ?? 0).toBeGreaterThan(0);
    expect(result.byKind.secret ?? 0).toBe(0);
    expect(result.byKind.gap ?? 0).toBe(0);
  });

  test("the scene revision used as the public number", () => {
    const impl = leaky((change, _before, after) => {
      for (const audience of ["player", "display"] as const) {
        change.messages[audience] = change.messages[audience].map((e) => ({
          ...e,
          seq: after.revision,
        }));
      }
    });
    const result = runBattery(impl, SMALL);
    expect(result.byKind["forbidden-number"] ?? 0).toBeGreaterThan(0);
  });

  test("a hidden token counted in the snapshot", () => {
    const impl = leaky(
      () => {},
      (scene, audience, seq) => {
        const real = realBoard.snapshot(scene, audience, seq);
        return {
          ...real,
          scene: {
            ...real.scene,
            total: scene.tokens.length,
          } as typeof real.scene,
        };
      },
    );
    const result = runBattery(impl, SMALL);
    expect(result.byKind.schema ?? 0).toBeGreaterThan(0);
    expect(result.byKind["forbidden-key"] ?? 0).toBeGreaterThan(0);
  });

  test("the message check flags a hidden id, name or color in any field", () => {
    const ctx = {
      roomId: "room",
      sceneId: "scene",
      secrets: ["tok-000001", "tname-000002", "tcolor-000003"],
      allowed: new Set<string>(),
      visibleBefore: new Set<string>(),
    };
    for (const bad of [
      { type: "token.removed", tokenId: "tok-000001" },
      {
        type: "token.updated",
        token: {
          id: "visible",
          x: 0,
          y: 0,
          width: 1,
          height: 1,
          name: "tname-000002",
          color: "red",
          assetId: null,
        },
      },
      {
        type: "drawing.created",
        drawing: {
          id: "d",
          data: { kind: "line", from: [0, 0], to: [1, 1] },
          color: "tcolor-000003",
          thickness: 1,
        },
      },
    ]) {
      const report = newReport();
      checkPublicMessage(
        { ...bad, roomId: "room", sceneId: "scene", seq: 1 },
        ctx,
        report,
      );
      expect(report.counts.get("secret")).toBe(1);
    }
    // The same removal is fine when the player knew the token.
    const report = newReport();
    checkPublicMessage(
      {
        type: "token.removed",
        roomId: "room",
        sceneId: "scene",
        seq: 1,
        tokenId: "tok-000001",
      },
      { ...ctx, visibleBefore: new Set(["tok-000001"]) },
      report,
    );
    expect(report.total).toBe(0);
  });
});
