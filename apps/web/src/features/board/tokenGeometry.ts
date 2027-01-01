import { BOARD_MAX_COORDINATE } from "@role-manager/protocol";
import type { BoardToken } from "./boardState";
import type { Point } from "./view";

/*
 * Where a token goes (F4-8). Pure. A token stores its top-left corner (D-70), so snapping
 * puts that corner on a grid line: a token that is a whole number of cells wide then fills
 * whole cells.
 */

export interface GridSpec {
  size: number;
  offsetX: number;
  offsetY: number;
}

/** Keeps a position inside what the protocol accepts. */
const clamp = (value: number) =>
  Math.max(-BOARD_MAX_COORDINATE, Math.min(BOARD_MAX_COORDINATE, value));

/** `-0` is a number nobody wants to see or send. */
const plain = (value: number) => (Object.is(value, -0) ? 0 : value);

/**
 * The grid line nearest to `value`. A tie goes up (toward +infinity), as `Math.round`
 * does: -35 with cells of 70 lands on 0, 35 on 70. Without a usable cell size, the value stays.
 */
export function snapValue(value: number, size: number, offset: number): number {
  if (!(size > 0) || !Number.isFinite(value)) return value;
  return plain(Math.round((value - offset) / size) * size + offset);
}

export function snapPosition(position: Point, grid: GridSpec): Point {
  return {
    x: snapValue(position.x, grid.size, grid.offsetX),
    y: snapValue(position.y, grid.size, grid.offsetY),
  };
}

/** The position after a drop: snapped if asked, and always inside the allowed range. */
export function settlePosition(
  position: Point,
  grid: GridSpec,
  snap: boolean,
): Point {
  const next = snap ? snapPosition(position, grid) : position;
  return { x: clamp(next.x), y: clamp(next.y) };
}

/**
 * One keyboard step. With snapping, `cells` cells (a token off the grid lands on the nearest
 * line); without it, `cells` map units.
 */
export function stepPosition(
  position: Point,
  dx: -1 | 0 | 1,
  dy: -1 | 0 | 1,
  cells: number,
  grid: GridSpec,
  snap: boolean,
): Point {
  const unit = snap ? grid.size : 1;
  return settlePosition(
    { x: position.x + dx * cells * unit, y: position.y + dy * cells * unit },
    grid,
    snap,
  );
}

/** Keyboard step lengths: an arrow is one, with Shift it is five. */
export const STEP_CELLS = 1;
export const BIG_STEP_CELLS = 5;

/** Where a new token goes so that it is centred on `center`. */
export function centeredPosition(
  center: Point,
  tokenSize: number,
  grid: GridSpec,
  snap: boolean,
): Point {
  return settlePosition(
    { x: center.x - tokenSize / 2, y: center.y - tokenSize / 2 },
    grid,
    snap,
  );
}

/** The topmost token (the last one drawn) that contains the point, if any. */
export function hitToken<
  T extends Pick<BoardToken, "x" | "y" | "width" | "height">,
>(tokens: readonly T[], point: Point): T | undefined {
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    const token = tokens[i]!;
    if (
      point.x >= token.x &&
      point.x <= token.x + token.width &&
      point.y >= token.y &&
      point.y <= token.y + token.height
    ) {
      return token;
    }
  }
  return undefined;
}

/** Colours a token can have: the id is for the texts, the value is what the board stores. */
export const TOKEN_COLORS = [
  { id: "red", value: "#dc2626" },
  { id: "orange", value: "#ea580c" },
  { id: "yellow", value: "#ca8a04" },
  { id: "green", value: "#16a34a" },
  { id: "teal", value: "#0d9488" },
  { id: "blue", value: "#2563eb" },
  { id: "purple", value: "#9333ea" },
  { id: "pink", value: "#db2777" },
  { id: "grey", value: "#52525b" },
] as const;

export const DEFAULT_TOKEN_COLOR = TOKEN_COLORS[5].value;

/** A steady colour for a character: the same one every time, so the table learns it. */
export function characterColor(characterId: string): string {
  let hash = 0;
  for (const char of characterId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return TOKEN_COLORS[hash % TOKEN_COLORS.length]!.value;
}

/** Size limits of a token, in cells. */
export const TOKEN_MIN_CELLS = 0.5;
export const TOKEN_MAX_CELLS = 10;

export function clampCells(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(TOKEN_MAX_CELLS, Math.max(TOKEN_MIN_CELLS, value));
}

/**
 * The size after a «+» or «−» of the card (R-4): half a cell up to one, then whole cells,
 * always inside the limits. Off the steps (1.5, say) it goes to the next one in that direction.
 */
export function stepCells(cells: number, direction: 1 | -1): number {
  const next =
    direction === 1
      ? cells < 0.5
        ? 0.5
        : cells < 1
          ? 1
          : Math.floor(cells + 1e-9) + 1
      : cells <= 1
        ? 0.5
        : Math.ceil(cells - 1e-9) - 1;
  return clampCells(next, cells);
}

/** «1×1», «2×2», «0,5×0,5»: how many cells a token covers, as the card says it. */
export function cellsLabel(cells: number): string {
  const text = String(Math.round(cells * 100) / 100).replace(".", ",");
  return `${text}×${text}`;
}

/**
 * «Goblin», then «Goblin 2», «Goblin 3»… : the next free name among those on the board.
 */
export function nextName(base: string, taken: readonly string[]): string {
  let last = 0;
  for (const name of taken) {
    if (name === base) last = Math.max(last, 1);
    else if (name.startsWith(`${base} `)) {
      const n = Number(name.slice(base.length + 1));
      if (Number.isInteger(n) && n > 0) last = Math.max(last, n);
    }
  }
  return last === 0 ? base : `${base} ${last + 1}`;
}

/**
 * `at`, or the nearest square around it with no token on it, so tokens added one after
 * another do not pile up. `size` is the side of the new token; the others may be larger.
 */
export function freeSpot(
  at: { x: number; y: number },
  tokens: readonly { x: number; y: number; width: number; height: number }[],
  size: number,
): { x: number; y: number } {
  const free = (spot: { x: number; y: number }) =>
    tokens.every(
      (t) =>
        spot.x + size <= t.x ||
        t.x + t.width <= spot.x ||
        spot.y + size <= t.y ||
        t.y + t.height <= spot.y,
    );
  if (free(at)) return at;
  for (let ring = 1; ring <= 10; ring++) {
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const spot = { x: at.x + dx * size, y: at.y + dy * size };
        if (free(spot)) return spot;
      }
    }
  }
  return at;
}

/** Average width of a letter of the bold label, as a share of the font size. */
const LETTER_WIDTH = 0.6;
export const LABEL_LINE_HEIGHT = 1.1;

/**
 * The font size of the name written on a token: as large as usual, smaller when the name
 * needs it so that it wraps between words and stays inside. A name that does not fit even
 * at the smallest size is cut with an ellipsis by the canvas.
 */
export function labelFontSize(
  name: string,
  width: number,
  height: number,
): number {
  const max = Math.max(8, Math.min(height * 0.28, 28));
  const min = Math.max(8, Math.min(height * 0.15, max));
  const words = name.trim().split(/\s+/);
  for (let size = max; size > min; size -= 1) {
    const perLine = Math.floor((width * 0.9) / (size * LETTER_WIDTH));
    let lines = 1;
    let used = 0;
    let broken = false;
    for (const word of words) {
      if (word.length > perLine) broken = true;
      const next = used === 0 ? word.length : used + 1 + word.length;
      if (next > perLine && used > 0) {
        lines += 1;
        used = word.length;
      } else used = next;
    }
    if (!broken && lines * size * LABEL_LINE_HEIGHT <= height * 0.9)
      return size;
  }
  return min;
}
