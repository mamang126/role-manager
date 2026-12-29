import { LAB_MAP, LAB_TOKEN_COUNT } from "./messages";

export const TOKEN_RADIUS = 60;
export const GRID_STEP = 200;

/** Deterministic start position, so the display draws the same layout without a snapshot. */
export function initialPosition(id: number): { x: number; y: number } {
  const col = id % 8;
  const row = Math.floor(id / 8);
  return { x: 400 + col * 450, y: 400 + row * 500 };
}

export const TOKEN_IDS = Array.from({ length: LAB_TOKEN_COUNT }, (_, i) => i);
export { LAB_MAP };
