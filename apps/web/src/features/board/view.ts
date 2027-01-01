/** Pure view math of the board. The view is a transform of the stage; scene data stays in map units. */
export interface View {
  x: number;
  y: number;
  scale: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const MIN_SCALE = 0.05;
export const MAX_SCALE = 8;
/** Zoom step of the buttons and the keyboard. */
export const ZOOM_STEP = 1.25;
/** Grid lines closer than this on screen (pixels) are not drawn: it would be a grey wash. */
export const MIN_GRID_PIXELS = 6;

export function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/** Sets a new scale keeping the map point under `center` (screen pixels) where it is. */
export function zoomAround(view: View, center: Point, nextScale: number): View {
  const scale = clampScale(nextScale);
  const mapX = (center.x - view.x) / view.scale;
  const mapY = (center.y - view.y) / view.scale;
  return { x: center.x - mapX * scale, y: center.y - mapY * scale, scale };
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Two-finger gesture: the midpoint pans, the distance zooms. `from` and `to` are the two
 * touch points before and after.
 */
export function pinchView(
  view: View,
  from: readonly [Point, Point],
  to: readonly [Point, Point],
): View {
  const before = distance(from[0], from[1]);
  const after = distance(to[0], to[1]);
  const centerFrom = midpoint(from[0], from[1]);
  const centerTo = midpoint(to[0], to[1]);
  const panned = {
    x: view.x + (centerTo.x - centerFrom.x),
    y: view.y + (centerTo.y - centerFrom.y),
    scale: view.scale,
  };
  const ratio = before > 0 ? after / before : 1;
  return zoomAround(panned, centerTo, view.scale * ratio);
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** Sides of the viewport covered by something that floats over the map, in pixels. */
export interface Insets {
  left: number;
  bottom: number;
}

/** The view that shows `bounds` whole, centred in what `insets` leave free, with a margin. */
export function fitView(
  bounds: Bounds,
  viewport: { width: number; height: number },
  margin = 24,
  insets: Insets = { left: 0, bottom: 0 },
): View {
  const freeW = viewport.width - insets.left;
  const freeH = viewport.height - insets.bottom;
  const availableW = Math.max(1, freeW - margin * 2);
  const availableH = Math.max(1, freeH - margin * 2);
  const scale = clampScale(
    Math.min(availableW / bounds.width, availableH / bounds.height),
  );
  return {
    scale,
    x: insets.left + (freeW - bounds.width * scale) / 2 - bounds.x * scale,
    y: (freeH - bounds.height * scale) / 2 - bounds.y * scale,
  };
}

/** The part of the map that a viewport shows, in map units. */
export function visibleBounds(
  view: View,
  viewport: { width: number; height: number },
): Bounds {
  return {
    x: -view.x / view.scale,
    y: -view.y / view.scale,
    width: viewport.width / view.scale,
    height: viewport.height / view.scale,
  };
}

/** Positions of the grid lines along one axis that fall inside `[from, to]`. */
export function gridLines(
  from: number,
  to: number,
  size: number,
  offset: number,
): number[] {
  if (!(size > 0) || !(to >= from)) return [];
  const first = Math.ceil((from - offset) / size);
  const last = Math.floor((to - offset) / size);
  const lines: number[] = [];
  for (let i = first; i <= last; i += 1) lines.push(offset + i * size);
  return lines;
}

interface SceneContent {
  gridSize: number;
  tokens: readonly { x: number; y: number; width: number; height: number }[];
  drawings: readonly {
    data:
      | { kind: "stroke"; points: readonly (readonly [number, number])[] }
      | {
          kind: "line" | "arrow";
          from: readonly [number, number];
          to: readonly [number, number];
        }
      | {
          kind: "rectangle";
          x: number;
          y: number;
          width: number;
          height: number;
        }
      | { kind: "circle"; x: number; y: number; radius: number }
      | { kind: "gif"; x: number; y: number; width: number; height: number };
  }[];
}

/**
 * What to show when the scene has no map image: everything on it, or an empty area of
 * 20 x 15 cells. With an image the whole image is shown instead (the caller decides).
 */
export function contentBounds(scene: SceneContent): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const add = (x: number, y: number) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const t of scene.tokens) {
    add(t.x, t.y);
    add(t.x + t.width, t.y + t.height);
  }
  for (const { data } of scene.drawings) {
    if (data.kind === "stroke") for (const [x, y] of data.points) add(x, y);
    else if ("from" in data) {
      add(...data.from);
      add(...data.to);
    } else if (data.kind === "rectangle" || data.kind === "gif") {
      add(data.x, data.y);
      add(data.x + data.width, data.y + data.height);
    } else {
      add(data.x - data.radius, data.y - data.radius);
      add(data.x + data.radius, data.y + data.radius);
    }
  }
  if (!Number.isFinite(minX)) {
    return {
      x: 0,
      y: 0,
      width: scene.gridSize * 20,
      height: scene.gridSize * 15,
    };
  }
  // Never smaller than a few cells: a single token should not fill the screen.
  const width = Math.max(maxX - minX, scene.gridSize * 6);
  const height = Math.max(maxY - minY, scene.gridSize * 4);
  return {
    x: (minX + maxX) / 2 - width / 2,
    y: (minY + maxY) / 2 - height / 2,
    width,
    height,
  };
}

/** Smallest and largest cell, in map units (pixels of the image). */
export const GRID_MIN = 8;
export const GRID_MAX = 1000;
/** Arrow keys move the grid by this much, or by `GRID_NUDGE_BIG` with Shift. */
export const GRID_NUDGE = 1;
export const GRID_NUDGE_BIG = 10;

/** The three numbers of a grid: cell size and where it starts. */
export interface GridDraft {
  size: number;
  offsetX: number;
  offsetY: number;
}

/** A whole cell size between `GRID_MIN` and `GRID_MAX`; anything that is not a number is `fallback`. */
export function clampGridSize(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(GRID_MAX, Math.max(GRID_MIN, Math.round(value)));
}

/** An offset is only meaningful inside one cell: it wraps into `[0, size)`. */
export function wrapOffset(value: number, size: number): number {
  if (!Number.isFinite(value) || !(size > 0)) return 0;
  const wrapped = ((Math.round(value) % size) + size) % size;
  // `-0` would print as "-0" and compare unequal to 0 with Object.is.
  return wrapped === 0 ? 0 : wrapped;
}

/** Cleans a draft: valid size, offsets inside one cell. */
export function normalizeGrid(
  draft: GridDraft,
  fallback: GridDraft,
): GridDraft {
  const size = clampGridSize(draft.size, fallback.size);
  return {
    size,
    offsetX: wrapOffset(draft.offsetX, size),
    offsetY: wrapOffset(draft.offsetY, size),
  };
}

/** Reads what a person typed in a number box; an empty or broken box keeps `fallback`. */
export function parseGridNumber(text: string, fallback: number): number {
  if (text.trim() === "") return fallback;
  const value = Number(text);
  return Number.isFinite(value) ? value : fallback;
}

const NUDGES: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * Moves the grid with an arrow key: by 1, or by 10 with Shift. The grid moves the way the
 * arrow points. Another key returns `null`.
 */
export function nudgeGrid(
  draft: GridDraft,
  key: string,
  shift: boolean,
): GridDraft | null {
  const direction = NUDGES[key];
  if (!direction) return null;
  const step = shift ? GRID_NUDGE_BIG : GRID_NUDGE;
  return {
    ...draft,
    offsetX: wrapOffset(draft.offsetX + direction[0] * step, draft.size),
    offsetY: wrapOffset(draft.offsetY + direction[1] * step, draft.size),
  };
}

/** What differs between the saved grid and the draft, as a `scene.update` body; `null` if nothing. */
export function gridChanges(
  saved: GridDraft,
  draft: GridDraft,
): { gridSize?: number; gridOffsetX?: number; gridOffsetY?: number } | null {
  const changes: {
    gridSize?: number;
    gridOffsetX?: number;
    gridOffsetY?: number;
  } = {};
  if (draft.size !== saved.size) changes.gridSize = draft.size;
  if (draft.offsetX !== saved.offsetX) changes.gridOffsetX = draft.offsetX;
  if (draft.offsetY !== saved.offsetY) changes.gridOffsetY = draft.offsetY;
  return Object.keys(changes).length > 0 ? changes : null;
}
