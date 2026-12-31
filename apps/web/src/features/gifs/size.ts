/** Smallest side of a GIF on the board, in map units. */
export const GIF_MIN_SIDE = 20;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A GIF of these proportions in the middle of what is seen, taking a third of it. */
export function placeGif(
  view: Box,
  gif: { width: number; height: number },
): Box {
  const scale = Math.min(
    view.width / 3 / gif.width,
    view.height / 3 / gif.height,
  );
  const width = Math.max(GIF_MIN_SIDE, Math.round(gif.width * scale));
  const height = Math.max(GIF_MIN_SIDE, Math.round(gif.height * scale));
  return {
    x: Math.round(view.x + (view.width - width) / 2),
    y: Math.round(view.y + (view.height - height) / 2),
    width,
    height,
  };
}

/** The same box, larger or smaller around its centre. */
export function resizeBox<T extends Box>(box: T, factor: number): T {
  const least = GIF_MIN_SIDE / Math.min(box.width, box.height);
  const by = Math.max(factor, least);
  const width = Math.round(box.width * by);
  const height = Math.round(box.height * by);
  return {
    ...box,
    x: Math.round(box.x + (box.width - width) / 2),
    y: Math.round(box.y + (box.height - height) / 2),
    width,
    height,
  };
}
