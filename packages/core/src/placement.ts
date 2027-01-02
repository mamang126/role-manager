/*
 * Where to put new tokens (D-93): free squares of the grid, as near as can be to a point.
 * The game master drags them where they belong afterwards.
 */

export interface Square {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SquareGrid {
  size: number;
  offsetX: number;
  offsetY: number;
}

/** How far from the point it looks, in squares, before piling them up on it. */
const REACH = 40;

const overlap = (a: Square, b: Square) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

/** The squares around the origin, nearest first; ties in reading order. */
function around(reach: number): [number, number][] {
  const out: [number, number][] = [];
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) out.push([dx, dy]);
  }
  return out.sort(
    ([ax, ay], [bx, by]) => ax * ax + ay * ay - (bx * bx + by * by),
  );
}

/**
 * `count` places for tokens of `cells` squares of side, none over another or over what is
 * `occupied`.
 */
export function freeSquares({
  center,
  cells,
  count,
  grid,
  occupied,
}: {
  center: { x: number; y: number };
  cells: number;
  count: number;
  grid: SquareGrid;
  occupied: readonly Square[];
}): Square[] {
  const side = cells * grid.size;
  // The top left corner that leaves the first one centred on the point, on a grid line.
  const snap = (value: number, offset: number) =>
    offset + Math.round((value - side / 2 - offset) / grid.size) * grid.size;
  const left = snap(center.x, grid.offsetX);
  const top = snap(center.y, grid.offsetY);
  const taken = [...occupied];
  const found: Square[] = [];
  for (const [dx, dy] of around(REACH)) {
    if (found.length === count) break;
    const square = {
      x: left + dx * grid.size,
      y: top + dy * grid.size,
      width: side,
      height: side,
    };
    if (taken.some((other) => overlap(square, other))) continue;
    taken.push(square);
    found.push(square);
  }
  while (found.length < count) {
    found.push({ x: left, y: top, width: side, height: side });
  }
  return found;
}
