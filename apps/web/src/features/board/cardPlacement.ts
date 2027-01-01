/*
 * Where the small card of a token or a place goes on the board (R-4). Pure: the caller reads
 * the anchor and the obstacles from the screen. All rectangles are in pixels, relative to the
 * same corner (the map area).
 */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

export type CardSide = "above" | "below" | "right" | "left" | "dock";

export interface CardPlacement {
  x: number;
  y: number;
  side: CardSide;
}

/** Space kept between the card and the edge of the map area. */
export const CARD_MARGIN = 8;
/** Space between the card and what it is about. */
export const CARD_GAP = 10;

const SIDES: readonly CardSide[] = ["above", "below", "right", "left"];

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

/** `value` kept between `min` and `max`; if they cross, `min` wins. */
const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

interface Options {
  /** What the card is about: the token or the marker, on screen (it may be partly outside). */
  anchor: Rect;
  card: Size;
  bounds: Size;
  /** What the card must not cover: the tools, the tray, the zoom buttons. */
  avoid?: readonly Rect[];
  /** The sides to try, best first. */
  order?: readonly CardSide[];
}

/**
 * The card goes on the first side of the anchor where it fits whole and covers nothing to
 * avoid; it slides along that side to stay inside the bounds. With no such side (a token at
 * a corner, a tray in the way, a narrow screen) it is docked at the bottom, moved off
 * whatever it would cover if there is room. It is never hidden: a card for something off
 * screen still has to be reachable.
 */
export function placeCard({
  anchor,
  card,
  bounds,
  avoid = [],
  order = SIDES,
}: Options): CardPlacement {
  const width = Math.min(
    card.width,
    Math.max(0, bounds.width - 2 * CARD_MARGIN),
  );
  const height = Math.min(
    card.height,
    Math.max(0, bounds.height - 2 * CARD_MARGIN),
  );
  const minX = CARD_MARGIN;
  const minY = CARD_MARGIN;
  const maxX = bounds.width - CARD_MARGIN - width;
  const maxY = bounds.height - CARD_MARGIN - height;
  const centerX = anchor.x + anchor.width / 2;
  const centerY = anchor.y + anchor.height / 2;

  for (const side of order) {
    if (side === "dock") continue;
    const along = side === "above" || side === "below";
    const fixed = along
      ? side === "above"
        ? anchor.y - CARD_GAP - height
        : anchor.y + anchor.height + CARD_GAP
      : side === "left"
        ? anchor.x - CARD_GAP - width
        : anchor.x + anchor.width + CARD_GAP;
    if (along ? fixed < minY || fixed > maxY : fixed < minX || fixed > maxX)
      continue;
    // Centred on the anchor, or slid past what is in the way.
    const slides = along
      ? [
          clamp(centerX - width / 2, minX, maxX),
          ...avoid.map((a) => clamp(a.x + a.width + CARD_GAP, minX, maxX)),
        ]
      : [
          clamp(centerY - height / 2, minY, maxY),
          ...avoid.flatMap((a) => [
            clamp(a.y - CARD_GAP - height, minY, maxY),
            clamp(a.y + a.height + CARD_GAP, minY, maxY),
          ]),
        ];
    for (const slide of slides) {
      const x = along ? slide : fixed;
      const y = along ? fixed : slide;
      const rect = { x, y, width, height };
      if (!avoid.some((a) => overlaps(rect, a))) return { x, y, side };
    }
  }

  // Docked at the bottom, as near the anchor as it can be horizontally.
  const x0 = clamp(centerX - width / 2, minX, maxX);
  const xs = [
    x0,
    ...avoid.map((a) => clamp(a.x + a.width + CARD_GAP, minX, maxX)),
  ];
  const ys = [
    maxY,
    ...avoid.flatMap((a) => [
      a.y - CARD_GAP - height,
      a.y + a.height + CARD_GAP,
    ]),
  ]
    .filter((y) => y >= minY && y <= maxY)
    .sort((a, b) => b - a);
  for (const y of ys) {
    for (const x of xs) {
      const rect = { x, y, width, height };
      if (!avoid.some((a) => overlaps(rect, a))) return { x, y, side: "dock" };
    }
  }
  return { x: x0, y: clamp(maxY, minY, maxY), side: "dock" };
}
