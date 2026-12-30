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

/** The view that shows `bounds` whole, centred, inside a viewport with some margin. */
export function fitView(
  bounds: Bounds,
  viewport: { width: number; height: number },
  margin = 24,
): View {
  const availableW = Math.max(1, viewport.width - margin * 2);
  const availableH = Math.max(1, viewport.height - margin * 2);
  const scale = clampScale(
    Math.min(availableW / bounds.width, availableH / bounds.height),
  );
  return {
    scale,
    x: (viewport.width - bounds.width * scale) / 2 - bounds.x * scale,
    y: (viewport.height - bounds.height * scale) / 2 - bounds.y * scale,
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
          kind: "line";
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
      | { kind: "circle"; x: number; y: number; radius: number };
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
    else if (data.kind === "line") {
      add(...data.from);
      add(...data.to);
    } else if (data.kind === "rectangle") {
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
