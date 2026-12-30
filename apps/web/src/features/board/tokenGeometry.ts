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
