import { describe, expect, test } from "bun:test";
import { CARD_GAP, CARD_MARGIN, placeCard, type Rect } from "./cardPlacement";

const bounds = { width: 1000, height: 600 };
const card = { width: 300, height: 100 };
const token = (x: number, y: number): Rect => ({ x, y, width: 60, height: 60 });

describe("placeCard", () => {
  test("goes above the anchor, centred on it", () => {
    const at = placeCard({ anchor: token(470, 300), card, bounds });
    expect(at.side).toBe("above");
    expect(at.x).toBe(500 - 150);
    expect(at.y).toBe(300 - CARD_GAP - 100);
  });

  test("flips below when there is no room above", () => {
    const at = placeCard({ anchor: token(470, 40), card, bounds });
    expect(at.side).toBe("below");
    expect(at.y).toBe(40 + 60 + CARD_GAP);
  });

  test("slides along the side to stay inside the bounds", () => {
    const left = placeCard({ anchor: token(0, 300), card, bounds });
    expect(left.x).toBe(CARD_MARGIN);
    const right = placeCard({ anchor: token(950, 300), card, bounds });
    expect(right.x).toBe(1000 - CARD_MARGIN - 300);
  });

  test("goes beside the anchor when above and below are taken", () => {
    const tall = { width: 300, height: 400 };
    const at = placeCard({ anchor: token(600, 270), card: tall, bounds });
    expect(at.side).toBe("right");
    expect(at.x).toBe(660 + CARD_GAP);
  });

  test("keeps off the tools and the tray", () => {
    const rail = { x: 0, y: 200, width: 90, height: 300 };
    const at = placeCard({
      anchor: token(100, 300),
      card,
      bounds,
      avoid: [rail],
      order: ["left", "above"],
    });
    // Left of the token would be under the rail: above is tried next.
    expect(at.side).toBe("above");
  });

  test("docks at the bottom, off the bottom-left buttons, when nothing fits", () => {
    const controls = { x: 12, y: 340, width: 220, height: 52 };
    const at = placeCard({
      anchor: { x: 20, y: 30, width: 320, height: 330 },
      card: { width: 344, height: 110 },
      bounds: { width: 360, height: 400 },
      avoid: [controls],
    });
    expect(at.side).toBe("dock");
    expect(at.y + 110 + CARD_GAP).toBeLessThanOrEqual(controls.y);
  });

  test("a card wider than the screen shrinks to it", () => {
    const at = placeCard({
      anchor: token(150, 250),
      card: { width: 500, height: 100 },
      bounds: { width: 360, height: 700 },
    });
    expect(at.x).toBe(CARD_MARGIN);
  });

  test("an anchor off screen still gets a card inside the bounds", () => {
    const at = placeCard({ anchor: token(-500, -500), card, bounds });
    expect(at.x).toBeGreaterThanOrEqual(CARD_MARGIN);
    expect(at.y).toBeGreaterThanOrEqual(CARD_MARGIN);
    expect(at.x + 300).toBeLessThanOrEqual(1000 - CARD_MARGIN);
    expect(at.y + 100).toBeLessThanOrEqual(600 - CARD_MARGIN);
  });
});
