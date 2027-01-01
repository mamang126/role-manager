import { DUNGEON_CELL as CELL, type CellRect } from "@role-manager/protocol";
import { createRng } from "../random";
import type { DungeonDrawing } from "./view";

/*
 * A dungeon in ink on paper, in map units (D-84). What has not been uncovered is left as
 * dark as the rock. Strokes depend only on their cell, so uncovering more does not move
 * what was already drawn.
 */

/** The colour around the board, so the unexplored has no edge. */
const DARK = "#0b1210";
const PAPER = "#d9d0bb";
const FLOOR = "#f3eedf";
const INK = "#2a251f";
const TRAP = "#a8261c";

/** Cells as `y * width + x`. */
function cellsOf(width: number, rects: readonly CellRect[]): Set<number> {
  const cells = new Set<number>();
  for (const [x, y, w, h] of rects)
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) cells.add(j * width + i);
  return cells;
}

const SIDES = [
  ["n", 0, -1],
  ["s", 0, 1],
  ["w", -1, 0],
  ["e", 1, 0],
] as const;

function line(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
) {
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
}

/** Short parallel strokes, the way old maps shade solid rock. */
function hatch(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const rng = createRng(x * 7349 + y * 9151 + 5);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x * CELL, y * CELL, CELL, CELL);
  ctx.clip();
  ctx.fillStyle = PAPER;
  ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (const [cx, cy] of [
    [0.25, 0.25],
    [0.75, 0.25],
    [0.25, 0.75],
    [0.75, 0.75],
  ] as const) {
    const angle = rng() * Math.PI;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const px = (x + cx + (rng() - 0.5) * 0.15) * CELL;
    const py = (y + cy + (rng() - 0.5) * 0.15) * CELL;
    for (let k = -1; k <= 1; k++) {
      const ox = -dy * k * 6;
      const oy = dx * k * 6;
      line(
        ctx,
        px + ox - dx * 13,
        py + oy - dy * 13,
        px + ox + dx * 13,
        py + oy + dy * 13,
      );
    }
  }
  ctx.stroke();
  ctx.restore();
}

function door(
  ctx: CanvasRenderingContext2D,
  d: DungeonDrawing["doors"][number],
) {
  ctx.save();
  ctx.translate((d.x + 0.5) * CELL, (d.y + 0.5) * CELL);
  // Drawn for someone walking to the right; turned for the other way.
  if (d.axis === "y") ctx.rotate(Math.PI / 2);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.fillStyle = FLOOR;
  const half = CELL / 2;
  // The jambs.
  ctx.beginPath();
  line(ctx, 0, -half, 0, -half + 7);
  line(ctx, 0, half - 7, 0, half);
  ctx.stroke();
  if (d.secret && !d.open) {
    // A wall that is not quite one.
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 4;
    ctx.beginPath();
    line(ctx, 0, -half + 7, 0, half - 7);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = INK;
    ctx.font = "bold 24px serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (d.axis === "y") ctx.rotate(-Math.PI / 2);
    ctx.fillText("S", 0, 0);
  } else if (d.open) {
    // The leaf, swung against the wall.
    ctx.fillRect(-4, -half + 5, half + 4, 12);
    ctx.strokeRect(-4, -half + 5, half + 4, 12);
  } else {
    ctx.fillRect(-7, -half + 7, 14, CELL - 14);
    ctx.strokeRect(-7, -half + 7, 14, CELL - 14);
    if (d.locked) {
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(0, -3, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-2, -1, 4, 10);
    }
  }
  ctx.restore();
}

/** Steps that get narrower the way they go down. */
function stairs(
  ctx: CanvasRenderingContext2D,
  s: DungeonDrawing["stairs"][number],
) {
  ctx.save();
  ctx.translate((s.x + 0.5) * CELL, (s.y + 0.5) * CELL);
  // Up stairs lead back out, towards the bottom of the map; down ones, further in.
  if (s.axis === "y") ctx.rotate(Math.PI / 2);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const x = -20 + i * 8;
    const half = 21 - i * 3;
    line(ctx, x, -half, x, half);
  }
  ctx.stroke();
  ctx.restore();
}

function prop(
  ctx: CanvasRenderingContext2D,
  p: DungeonDrawing["props"][number],
) {
  ctx.save();
  ctx.translate((p.x + 0.5) * CELL, (p.y + 0.5) * CELL);
  ctx.strokeStyle = INK;
  ctx.fillStyle = FLOOR;
  ctx.lineWidth = 2.5;
  const box = (x: number, y: number, w: number, h: number) => {
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
  };
  const disc = (x: number, y: number, r: number, filled = false) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    if (filled) ctx.fillStyle = INK;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = FLOOR;
  };
  const strokes = (...lines: [number, number, number, number][]) => {
    ctx.beginPath();
    for (const l of lines) line(ctx, ...l);
    ctx.stroke();
  };
  switch (p.kind) {
    case "chest":
      box(-15, -10, 30, 20);
      strokes([-15, -3, 15, -3], [0, -10, 0, 4]);
      break;
    case "sarcophagus":
      box(-13, -21, 26, 42);
      box(-8, -16, 16, 32);
      disc(0, -8, 4);
      break;
    case "altar":
      box(-19, -11, 38, 22);
      disc(-11, 0, 3, true);
      disc(11, 0, 3, true);
      break;
    case "table":
      box(-18, -12, 36, 24);
      box(-10, -20, 8, 6);
      box(2, 14, 8, 6);
      break;
    case "barrel":
      disc(0, 0, 12);
      disc(0, 0, 6);
      break;
    case "pillar":
      disc(0, 0, 11, true);
      break;
    case "rubble": {
      const rng = createRng(p.x * 131 + p.y * 977);
      for (let i = 0; i < 6; i++)
        disc((rng() - 0.5) * 30, (rng() - 0.5) * 30, 2 + rng() * 5);
      break;
    }
    case "statue":
      box(-13, -13, 26, 26);
      disc(0, 0, 8);
      disc(0, 0, 3, true);
      break;
    case "bed":
      box(-12, -20, 24, 40);
      box(-8, -17, 16, 8);
      strokes([-12, -3, 12, -3]);
      break;
    case "well":
      disc(0, 0, 18);
      disc(0, 0, 11, true);
      break;
  }
  ctx.restore();
}

function trap(
  ctx: CanvasRenderingContext2D,
  t: DungeonDrawing["traps"][number],
) {
  const x = (t.x + 0.5) * CELL;
  const y = (t.y + 0.5) * CELL;
  ctx.save();
  ctx.strokeStyle = TRAP;
  ctx.lineWidth = 5;
  ctx.beginPath();
  line(ctx, x - 13, y - 13, x + 13, y + 13);
  line(ctx, x + 13, y - 13, x - 13, y + 13);
  ctx.stroke();
  // Not on the table yet: boxed in dashes.
  if (t.armed) {
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(x - 20, y - 20, 40, 40);
  }
  ctx.restore();
}

export function renderDungeon(
  ctx: CanvasRenderingContext2D,
  dungeon: DungeonDrawing,
  { grid }: { grid: boolean },
) {
  const { width, height } = dungeon;
  const floor = cellsOf(width, dungeon.floor);
  const at = (x: number, y: number) => y * width + x;

  ctx.fillStyle = DARK;
  ctx.fillRect(0, 0, width * CELL, height * CELL);

  // Where the way goes on into the dark, no rock is drawn: nor past a closed door.
  const unknown = new Set<number>();
  for (const o of dungeon.openings) {
    const [, dx, dy] = SIDES.find(([side]) => side === o.side)!;
    unknown.add(at(o.x + dx, o.y + dy));
  }
  for (const d of dungeon.doors) {
    const step = d.axis === "x" ? 1 : width;
    for (const beyond of [at(d.x, d.y) - step, at(d.x, d.y) + step])
      if (!floor.has(beyond)) unknown.add(beyond);
  }

  const rock = new Set<number>();
  for (const cell of floor) {
    const x = cell % width;
    const y = Math.floor(cell / width);
    for (let j = y - 1; j <= y + 1; j++)
      for (let i = x - 1; i <= x + 1; i++) {
        const next = at(i, j);
        if (i < 0 || j < 0 || i >= width || j >= height) continue;
        if (!floor.has(next) && !unknown.has(next)) rock.add(next);
      }
  }
  for (const cell of rock) hatch(ctx, cell % width, Math.floor(cell / width));

  ctx.fillStyle = FLOOR;
  for (const [x, y, w, h] of dungeon.floor)
    ctx.fillRect(x * CELL, y * CELL, w * CELL, h * CELL);

  if (grid) {
    ctx.strokeStyle = "rgba(42, 37, 31, 0.3)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const cell of floor) {
      const x = (cell % width) * CELL;
      const y = Math.floor(cell / width) * CELL;
      line(ctx, x, y, x + CELL, y);
      line(ctx, x, y, x, y + CELL);
    }
    ctx.stroke();
  }

  // Walls: every side of the floor that gives onto something that is not floor.
  const open = new Set(dungeon.openings.map((o) => `${o.x},${o.y},${o.side}`));
  const doorways = new Map(dungeon.doors.map((d) => [at(d.x, d.y), d.axis]));
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const cell of floor) {
    const x = cell % width;
    const y = Math.floor(cell / width);
    for (const [side, dx, dy] of SIDES) {
      if (floor.has(at(x + dx, y + dy)) || open.has(`${x},${y},${side}`))
        continue;
      // The door itself closes the ends of its cell.
      if (doorways.get(cell) === (dx ? "x" : "y")) continue;
      const x1 = (x + (dx > 0 ? 1 : 0)) * CELL;
      const y1 = (y + (dy > 0 ? 1 : 0)) * CELL;
      line(ctx, x1, y1, x1 + (dy ? CELL : 0), y1 + (dx ? CELL : 0));
    }
  }
  ctx.stroke();

  for (const s of dungeon.stairs) stairs(ctx, s);
  for (const p of dungeon.props) prop(ctx, p);
  for (const t of dungeon.traps) trap(ctx, t);
  for (const d of dungeon.doors) door(ctx, d);

  // The game master's marks, over everything.
  ctx.fillStyle = "rgba(30, 36, 66, 0.45)";
  for (const [x, y, w, h] of dungeon.dark ?? [])
    ctx.fillRect(x * CELL, y * CELL, w * CELL, h * CELL);

  if (dungeon.selected?.length) {
    ctx.fillStyle = "rgba(234, 122, 20, 0.28)";
    for (const [x, y, w, h] of dungeon.selected)
      ctx.fillRect(x * CELL, y * CELL, w * CELL, h * CELL);
  }

  ctx.font = "bold 26px serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const n of dungeon.numbers ?? []) {
    const x = (n.x + 0.5) * CELL;
    const y = (n.y + 0.5) * CELL;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(x, y, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = FLOOR;
    ctx.fillText(String(n.number), x, y + 1);
  }
}

/** A canvas the size of the whole dungeon, one unit per pixel. */
export function dungeonCanvas(
  dungeon: DungeonDrawing,
  options: { grid: boolean },
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = dungeon.width * CELL;
  canvas.height = dungeon.height * CELL;
  renderDungeon(canvas.getContext("2d")!, dungeon, options);
  return canvas;
}
