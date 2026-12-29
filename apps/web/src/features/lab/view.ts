/** Pure view math for the board: a stage transform that zooms around a screen point. */
export interface View {
  x: number;
  y: number;
  scale: number;
}

export const MIN_SCALE = 0.2;
export const MAX_SCALE = 3;

export function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/**
 * Sets a new scale keeping the map point under `center` (screen coordinates) fixed.
 * Panning with the midpoint of two fingers is the same operation with a different center.
 */
export function zoomAround(
  view: View,
  center: { x: number; y: number },
  nextScale: number,
): View {
  const scale = clampScale(nextScale);
  const mapX = (center.x - view.x) / view.scale;
  const mapY = (center.y - view.y) / view.scale;
  return { x: center.x - mapX * scale, y: center.y - mapY * scale, scale };
}

/** Distance between two points (pinch gesture). */
export function distance(
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
