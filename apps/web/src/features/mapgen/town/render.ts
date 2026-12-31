import type { Point } from "../geometry";
import { HEIGHT, WIDTH, type Town } from "./generate";
import type { Place } from "./places";
import { centroid, distance, mix } from "./polygon";

export const COLOR_KEYS = [
  "ground",
  "roof",
  "water",
  "green",
  "wall",
  "text",
] as const;
export type ColorKey = (typeof COLOR_KEYS)[number];
export type Palette = Record<ColorKey, string>;

export const TOWN_STYLE_IDS = ["parchment", "colour", "ink", "night"] as const;
export type TownStyleId = (typeof TOWN_STYLE_IDS)[number];

export const PALETTES: Record<TownStyleId, Palette> = {
  parchment: {
    ground: "#cdc6b8",
    roof: "#a8a297",
    water: "#817b72",
    green: "#a9a492",
    wall: "#33302c",
    text: "#1a1917",
  },
  colour: {
    ground: "#e4d8ae",
    roof: "#b4664a",
    water: "#6d9dae",
    green: "#93a866",
    wall: "#4a3a30",
    text: "#261a12",
  },
  ink: {
    ground: "#f3eedf",
    roof: "#ddd4bd",
    water: "#c5cfcd",
    green: "#d5d9c0",
    wall: "#211e1a",
    text: "#14110e",
  },
  night: {
    ground: "#2c303b",
    roof: "#6d5c55",
    water: "#18243a",
    green: "#2b3d30",
    wall: "#c9bfa2",
    text: "#f2ead5",
  },
};

export const VIEWS = [
  "districts",
  "places",
  "title",
  "scale",
  "shadows",
  "roofs",
  "tint",
] as const;
export type View = (typeof VIEWS)[number];

export type TownLook = Record<View, boolean> & {
  palette: Palette;
  markers: Place[];
  /** Written instead of the made-up name of the town. */
  heading?: string;
};

export const DEFAULT_VIEW: Record<View, boolean> = {
  districts: true,
  places: true,
  title: true,
  scale: true,
  shadows: true,
  roofs: false,
  tint: false,
};

const TINTS = [
  "#c0392b",
  "#2471a3",
  "#1e8449",
  "#b9770e",
  "#7d3c98",
  "#117a65",
];

type Ctx = CanvasRenderingContext2D;
const FONT = '"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif';

/** `color` moved towards `other` by `amount`; both as `#rrggbb`. */
export function blend(color: string, other: string, amount: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return `#${[1, 3, 5]
    .map((i) =>
      Math.round(
        channel(color, i) + (channel(other, i) - channel(color, i)) * amount,
      )
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function path(ctx: Ctx, line: Point[], close = false) {
  ctx.beginPath();
  line.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (close) ctx.closePath();
}

function fill(ctx: Ctx, shape: Point[], color: string) {
  path(ctx, shape, true);
  ctx.fillStyle = color;
  ctx.fill();
}

function stroke(ctx: Ctx, color: string, width: number) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function label(
  ctx: Ctx,
  value: string,
  x: number,
  y: number,
  color: string,
  halo: string,
) {
  ctx.strokeStyle = halo;
  ctx.lineWidth = 5;
  ctx.strokeText(value, x, y);
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

/** A line along the longer side of a roof. */
function ridge(ctx: Ctx, shape: Point[], color: string) {
  let longest = 0;
  let angle = 0;
  shape.forEach((a, i) => {
    const b = shape[(i + 1) % shape.length]!;
    if (distance(a, b) > longest) {
      longest = distance(a, b);
      angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
  });
  const [x, y] = centroid(shape);
  const half = longest * 0.3;
  path(ctx, [
    [x - Math.cos(angle) * half, y - Math.sin(angle) * half],
    [x + Math.cos(angle) * half, y + Math.sin(angle) * half],
  ]);
  stroke(ctx, color, 1);
}

function compass(ctx: Ctx, palette: Palette) {
  ctx.save();
  ctx.translate(WIDTH - 100, HEIGHT - 100);
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  stroke(ctx, palette.wall, 1.5);
  for (let i = 0; i < 8; i++) {
    const long = i % 2 ? 30 : 52;
    ctx.save();
    ctx.rotate((i * Math.PI) / 4);
    for (const [side, color] of [
      [7, palette.wall],
      [-7, palette.ground],
    ] as const) {
      fill(
        ctx,
        [
          [0, -long],
          [side, -7],
          [0, 0],
        ],
        color,
      );
      stroke(ctx, palette.wall, 1);
    }
    ctx.restore();
  }
  ctx.font = `bold 22px ${FONT}`;
  label(ctx, "N", 0, -68, palette.text, palette.ground);
  ctx.restore();
}

function scaleBar(ctx: Ctx, metres: number, palette: Palette) {
  const span = [500, 200, 100, 50, 20].find((m) => m / metres <= 260) ?? 20;
  const length = span / metres;
  const x = 42;
  const y = HEIGHT - 44;
  path(ctx, [
    [x, y - 9],
    [x, y],
    [x + length, y],
    [x + length, y - 9],
  ]);
  stroke(ctx, palette.ground, 6);
  stroke(ctx, palette.wall, 2);
  path(ctx, [
    [x + length / 2, y - 6],
    [x + length / 2, y],
  ]);
  stroke(ctx, palette.wall, 2);
  ctx.font = `18px ${FONT}`;
  label(ctx, "0", x, y - 22, palette.text, palette.ground);
  label(ctx, `${span} m`, x + length, y - 22, palette.text, palette.ground);
}

/** Draws the whole map in `WIDTH` x `HEIGHT` units; scale the context for a larger image. */
export function renderTown(ctx: Ctx, town: Town, look: TownLook) {
  const { palette } = look;
  const { ground, roof, water, green, wall, text } = palette;
  const edge = blend(wall, ground, 0.12);
  // Outlines stay dark in the night style, where the walls are light.
  const ink =
    parseInt(wall.slice(1, 3), 16) > parseInt(ground.slice(1, 3), 16)
      ? blend(ground, "#000000", 0.55)
      : edge;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.letterSpacing = "0px";
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  for (const field of town.fields) {
    fill(ctx, field.shape, blend(ground, green, 0.25));
    ctx.save();
    ctx.clip();
    const [x, y] = centroid(field.shape);
    const reach = Math.max(...field.shape.map((p) => distance(p, [x, y])));
    const dx = Math.cos(field.angle);
    const dy = Math.sin(field.angle);
    ctx.beginPath();
    for (let d = -reach; d <= reach; d += 6.5) {
      ctx.moveTo(x - dy * d - dx * reach, y + dx * d - dy * reach);
      ctx.lineTo(x - dy * d + dx * reach, y + dx * d + dy * reach);
    }
    stroke(ctx, blend(ground, ink, 0.32), 1.6);
    ctx.restore();
  }
  for (const shape of town.greens) fill(ctx, shape, green);

  // The bank of the river, then the sea over it and then its water, which opens the mouth.
  if (town.river) {
    path(ctx, town.river.points);
    stroke(ctx, ink, town.river.width + 4);
  }
  if (town.sea) {
    fill(ctx, town.sea, water);
    stroke(ctx, ink, 2.5);
  }
  if (town.river) {
    path(ctx, town.river.points);
    stroke(ctx, water, town.river.width);
  }

  for (const road of town.roads) {
    path(ctx, road);
    stroke(ctx, blend(ground, ink, 0.6), 12);
    stroke(ctx, ground, 9);
  }
  for (const street of town.streets) {
    path(ctx, street);
    stroke(ctx, ground, 7);
  }
  if (town.plaza) fill(ctx, town.plaza, blend(ground, "#ffffff", 0.18));

  for (const { a, b, width } of town.bridges) {
    path(ctx, [a, b]);
    ctx.lineCap = "butt";
    stroke(ctx, ink, width + 4);
    stroke(ctx, ground, width);
    ctx.lineCap = "round";
  }
  for (const pier of town.piers) {
    path(ctx, pier);
    ctx.lineCap = "butt";
    stroke(ctx, ink, 7);
    stroke(ctx, ground, 4);
    ctx.lineCap = "round";
  }
  if (town.fountain) {
    const [x, y] = town.fountain;
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fillStyle = water;
    ctx.fill();
    stroke(ctx, ink, 2.5);
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fillStyle = ground;
    ctx.fill();
    stroke(ctx, ink, 1.5);
  }

  if (look.shadows)
    for (const { shape } of town.buildings)
      fill(
        ctx,
        shape.map(([x, y]): Point => [x + 2, y + 2.6]),
        blend(ground, "#000000", 0.45),
      );
  const tones = [
    roof,
    blend(roof, "#ffffff", 0.14),
    blend(roof, "#000000", 0.12),
  ];
  for (const { shape, tone, district } of town.buildings) {
    const own = look.tint && district >= 0;
    fill(
      ctx,
      shape,
      own
        ? blend(tones[tone]!, TINTS[district % TINTS.length]!, 0.45)
        : tones[tone]!,
    );
    stroke(ctx, ink, 1);
    if (look.roofs) ridge(ctx, shape, blend(tones[tone]!, "#000000", 0.35));
  }

  for (const tree of town.trees) {
    ctx.beginPath();
    ctx.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
    ctx.fillStyle = blend(green, "#000000", 0.18);
    ctx.fill();
    stroke(ctx, blend(green, "#000000", 0.45), 1);
  }

  for (const shape of [town.temple, town.keep]) {
    if (!shape) continue;
    fill(
      ctx,
      shape.map(([x, y]): Point => [x + 3, y + 4]),
      blend(ground, "#000000", 0.45),
    );
    fill(ctx, shape, blend(wall, roof, 0.22));
    stroke(ctx, ink, 2);
  }
  if (town.keep)
    for (const [x, y] of town.keep) {
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fillStyle = blend(wall, roof, 0.1);
      ctx.fill();
      stroke(ctx, ink, 1.5);
    }

  // Walls, leaving the gates open.
  for (const line of town.walls) {
    path(ctx, line);
    stroke(ctx, wall, 8);
    ctx.setLineDash([2, 5]);
    stroke(ctx, blend(wall, ground, 0.45), 2);
    ctx.setLineDash([]);
  }
  for (const gate of town.gates) {
    const dx = Math.cos(gate.angle) * 8;
    const dy = Math.sin(gate.angle) * 8;
    path(ctx, [
      [gate.x - dx, gate.y - dy],
      [gate.x + dx, gate.y + dy],
    ]);
    ctx.lineCap = "butt";
    stroke(ctx, ground, 11);
    ctx.lineCap = "round";
  }
  for (const [x, y] of town.towers) {
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fillStyle = wall;
    ctx.fill();
    stroke(ctx, blend(wall, ground, 0.4), 1.5);
  }

  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  if (look.districts)
    for (const district of town.districts) {
      ctx.save();
      ctx.translate(district.x, district.y);
      ctx.rotate(district.angle);
      ctx.font = `bold 24px ${FONT}`;
      ctx.letterSpacing = "3px";
      label(ctx, district.name.toUpperCase(), 0, 0, text, ground);
      ctx.restore();
    }
  ctx.letterSpacing = "0px";

  if (look.places)
    look.markers.forEach((place, n) => {
      ctx.beginPath();
      ctx.arc(place.x, place.y, 11, 0, Math.PI * 2);
      ctx.fillStyle = "#9b2c1c";
      ctx.fill();
      stroke(ctx, "#fff6e0", 2.5);
      ctx.fillStyle = "#fff6e0";
      ctx.font = `bold 14px ${FONT}`;
      ctx.fillText(String(n + 1), place.x, place.y + 1);
      if (!place.name.trim()) return;
      ctx.font = `bold 17px ${FONT}`;
      const half = ctx.measureText(place.name).width / 2;
      label(
        ctx,
        place.name,
        Math.max(half + 14, Math.min(WIDTH - half - 14, place.x)),
        place.y > HEIGHT - 40 ? place.y - 24 : place.y + 24,
        text,
        ground,
      );
    });

  if (look.title) {
    const heading = look.heading?.trim() || town.name;
    ctx.font = `bold 54px ${FONT}`;
    ctx.letterSpacing = "2px";
    const width = Math.min(ctx.measureText(heading).width, WIDTH - 120);
    const middle = mix([WIDTH / 2, 0], [WIDTH / 2, 100], 0.5);
    fill(
      ctx,
      [
        [middle[0] - width / 2 - 26, 16],
        [middle[0] + width / 2 + 26, 16],
        [middle[0] + width / 2 + 26, 86],
        [middle[0] - width / 2 - 26, 86],
      ],
      ground,
    );
    stroke(ctx, wall, 2);
    ctx.fillStyle = text;
    ctx.fillText(heading, middle[0], 53, WIDTH - 120);
    ctx.letterSpacing = "0px";
    compass(ctx, palette);
  }
  if (look.scale) scaleBar(ctx, town.metres, palette);

  ctx.strokeStyle = wall;
  ctx.lineWidth = 12;
  ctx.strokeRect(0, 0, WIDTH, HEIGHT);
}
