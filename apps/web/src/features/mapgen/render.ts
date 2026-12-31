import type { Point } from "./geometry";
import { HEIGHT, WIDTH, type Glyph, type Realm, type Site } from "./generate";
import { createRng } from "./random";

export interface Style {
  sea: string;
  land: string;
  ink: string;
  soft: string;
  ripple: string;
  river: string;
  forestWash: string | null;
  highWash: string | null;
  pine: string;
  leaf: string;
  peak: string;
  shade: string;
  road: string;
  text: string;
  halo: string;
  accent: string;
  texture: number;
  stroke: number;
  scale: number;
  riverScale: number;
  seaText: string;
}

export const STYLE_IDS = ["ink", "watercolor", "atlas"] as const;
export type StyleId = (typeof STYLE_IDS)[number];

export const STYLES: Record<StyleId, Style> = {
  ink: {
    sea: "#dccba2",
    land: "#efe2c0",
    ink: "#4b3420",
    soft: "rgba(75,52,32,0.45)",
    ripple: "75,52,32",
    river: "#6b5137",
    forestWash: null,
    highWash: null,
    pine: "#d9c89d",
    leaf: "#e2d2a8",
    peak: "#f3e8ca",
    shade: "rgba(75,52,32,0.38)",
    road: "#8a3b22",
    text: "#33210f",
    halo: "rgba(239,226,192,0.92)",
    accent: "#8a2f1d",
    texture: 1,
    stroke: 1,
    scale: 1,
    riverScale: 0.65,
    seaText: "#33210f",
  },
  watercolor: {
    sea: "#9dc0bf",
    land: "#eadfb4",
    ink: "#43352a",
    soft: "rgba(67,53,42,0.4)",
    ripple: "255,252,235",
    river: "#4f8598",
    forestWash: "rgba(118,148,84,0.45)",
    highWash: "rgba(160,126,92,0.34)",
    pine: "#54764c",
    leaf: "#7d9856",
    peak: "#e9dcc4",
    shade: "rgba(122,90,66,0.7)",
    road: "#96452b",
    text: "#2f2218",
    halo: "rgba(244,236,205,0.9)",
    accent: "#a23a22",
    texture: 0.8,
    stroke: 0.9,
    scale: 1,
    riverScale: 1,
    seaText: "#213b44",
  },
  atlas: {
    sea: "#28546b",
    land: "#cfc083",
    ink: "#1d241c",
    soft: "rgba(29,36,28,0.5)",
    ripple: "150,196,208",
    river: "#3c86a8",
    forestWash: "#8fa35c",
    highWash: "#b39a6b",
    pine: "#2f5a38",
    leaf: "#4a7a3b",
    peak: "#e8e2d2",
    shade: "#6d5a45",
    road: "#7a2e1c",
    text: "#14181a",
    halo: "rgba(250,246,230,0.95)",
    accent: "#c0392b",
    texture: 0,
    stroke: 1.5,
    scale: 1.2,
    riverScale: 1.3,
    seaText: "#f3efe0",
  },
};

type Ctx = CanvasRenderingContext2D;
const FONT = '"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif';

function trace(ctx: Ctx, lines: Point[][]) {
  ctx.beginPath();
  for (const line of lines) {
    line.forEach(([x, y], n) => (n ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  }
}

function shape(
  ctx: Ctx,
  points: number[],
  fill: string | null,
  stroke: string | null,
  width = 1,
) {
  ctx.beginPath();
  for (let i = 0; i < points.length; i += 2)
    i
      ? ctx.lineTo(points[i]!, points[i + 1]!)
      : ctx.moveTo(points[i]!, points[i + 1]!);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function drawGlyph(ctx: Ctx, g: Glyph, s: Style) {
  const { x, y, size: r, tilt } = g;
  const w = s.stroke;
  if (g.kind === "mountain") {
    const top = x + tilt * r * 0.5;
    ctx.beginPath();
    ctx.moveTo(x - r, y + r * 0.45);
    ctx.quadraticCurveTo(x - r * 0.4, y - r * 0.15, top, y - r * 0.95);
    ctx.quadraticCurveTo(x + r * 0.45, y - r * 0.1, x + r * 1.05, y + r * 0.45);
    ctx.fillStyle = s.peak;
    ctx.fill();
    shape(
      ctx,
      [
        top,
        y - r * 0.95,
        x + r * 1.05,
        y + r * 0.45,
        x + r * 0.2,
        y + r * 0.45,
        top + r * 0.12,
        y - r * 0.2,
      ],
      s.shade,
      null,
    );
    ctx.beginPath();
    ctx.moveTo(x - r, y + r * 0.45);
    ctx.quadraticCurveTo(x - r * 0.4, y - r * 0.15, top, y - r * 0.95);
    ctx.quadraticCurveTo(x + r * 0.45, y - r * 0.1, x + r * 1.05, y + r * 0.45);
    ctx.strokeStyle = s.ink;
    ctx.lineWidth = 1.5 * w;
    ctx.stroke();
    shape(
      ctx,
      [
        top,
        y - r * 0.95,
        top - r * 0.12,
        y - r * 0.45,
        top + r * 0.14,
        y - r * 0.2,
        top,
        y + r * 0.15,
      ],
      null,
      s.soft,
      w,
    );
  } else if (g.kind === "hill") {
    ctx.beginPath();
    ctx.moveTo(x - r, y + 3);
    ctx.quadraticCurveTo(x, y - r * 1.1, x + r, y + 3);
    ctx.fillStyle = s.land;
    ctx.fill();
    ctx.strokeStyle = s.ink;
    ctx.lineWidth = 1.1 * w;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + r * 0.2, y - r * 0.35);
    ctx.quadraticCurveTo(x + r * 0.5, y - r * 0.1, x + r * 0.55, y + 2);
    ctx.strokeStyle = s.soft;
    ctx.stroke();
  } else if (g.kind === "pine") {
    shape(ctx, [x, y, x, y + r * 0.45], null, s.ink, w);
    shape(
      ctx,
      [
        x,
        y - r * 1.35,
        x + r * 0.65,
        y + r * 0.1,
        x - r * 0.65,
        y + r * 0.1,
        x,
        y - r * 1.35,
      ],
      s.pine,
      s.ink,
      0.9 * w,
    );
  } else if (g.kind === "tree") {
    shape(ctx, [x, y, x, y + r * 0.55], null, s.ink, w);
    ctx.beginPath();
    ctx.ellipse(x, y - r * 0.45, r * 0.62, r * 0.7, 0, 0, Math.PI * 2);
    ctx.fillStyle = s.leaf;
    ctx.fill();
    ctx.strokeStyle = s.ink;
    ctx.lineWidth = 0.9 * w;
    ctx.stroke();
  } else {
    shape(ctx, [x - r, y - r * 0.4, x - r * 0.45, y + 1], null, s.soft, w);
    shape(ctx, [x, y - r, x, y + 1], null, s.soft, w);
    shape(ctx, [x + r, y - r * 0.4, x + r * 0.45, y + 1], null, s.soft, w);
  }
}

function drawSite(ctx: Ctx, site: Site, s: Style) {
  const { x, y, kind } = site;
  const w = 1.3 * s.stroke;
  const box = (bx: number, by: number, bw: number, bh: number, fill: string) =>
    shape(
      ctx,
      [bx, by, bx + bw, by, bx + bw, by + bh, bx, by + bh, bx, by],
      fill,
      s.ink,
      w,
    );
  const house = (hx: number, hy: number, r: number) => {
    box(hx - r, hy - r, r * 2, r * 1.6, s.peak);
    shape(
      ctx,
      [
        hx - r - 2,
        hy - r,
        hx,
        hy - r * 2.1,
        hx + r + 2,
        hy - r,
        hx - r - 2,
        hy - r,
      ],
      s.accent,
      s.ink,
      w,
    );
  };
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s.scale, s.scale);
  if (kind === "capital") {
    box(-17, -10, 34, 15, s.peak);
    for (const tx of [-17, 11]) {
      box(tx, -20, 7, 25, s.peak);
      shape(
        ctx,
        [tx - 2, -20, tx + 3.5, -31, tx + 9, -20, tx - 2, -20],
        s.accent,
        s.ink,
        w,
      );
    }
    box(-5, -24, 10, 29, s.peak);
    shape(ctx, [-7, -24, 0, -37, 7, -24, -7, -24], s.accent, s.ink, w);
    shape(ctx, [0, -37, 0, -45, 9, -42, 0, -39], s.accent, s.ink, w);
    box(-3, -3, 6, 8, s.ink);
  } else if (kind === "city") {
    house(-9, 2, 6);
    house(8, 3, 6);
    box(-3, -15, 7, 19, s.peak);
    shape(ctx, [-5, -15, 0.5, -26, 6, -15, -5, -15], s.accent, s.ink, w);
  } else if (kind === "village") {
    house(-5, 2, 5);
    house(7, 5, 4);
  } else if (kind === "tower") {
    box(-5, -20, 10, 25, s.peak);
    for (const tx of [-7, -2, 3]) box(tx, -25, 4, 5, s.peak);
    box(-1.5, -13, 3, 6, s.ink);
  } else if (kind === "ruins") {
    shape(
      ctx,
      [-13, 5, -13, -13, -10, -9, -8, -15, -7, 5, -13, 5],
      s.peak,
      s.ink,
      w,
    );
    shape(ctx, [1, 5, 1, -7, 4, -10, 7, -5, 7, 5, 1, 5], s.peak, s.ink, w);
    shape(ctx, [-4, 6, -2, 2, 0, 6, -4, 6], s.peak, s.ink, w);
    shape(ctx, [10, 6, 13, 1, 15, 6, 10, 6], s.peak, s.ink, w);
  } else {
    ctx.beginPath();
    ctx.moveTo(-14, 5);
    ctx.quadraticCurveTo(0, -26, 14, 5);
    ctx.closePath();
    ctx.fillStyle = s.peak;
    ctx.fill();
    ctx.strokeStyle = s.ink;
    ctx.lineWidth = w;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-5, 5);
    ctx.quadraticCurveTo(0, -12, 5, 5);
    ctx.closePath();
    ctx.fillStyle = s.ink;
    ctx.fill();
  }
  ctx.restore();
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

function text(
  ctx: Ctx,
  value: string,
  x: number,
  y: number,
  s: Style,
  color = s.text,
) {
  ctx.lineJoin = "round";
  ctx.strokeStyle = s.halo;
  ctx.lineWidth = 5;
  ctx.strokeText(value, x, y);
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

/** Title plate and compass rose. */
function drawTitle(ctx: Ctx, heading: string, s: Style) {
  ctx.font = `bold 36px ${FONT}`;
  ctx.letterSpacing = "3px";
  const title = heading.toUpperCase();
  const plate = Math.min(ctx.measureText(title).width + 70, WIDTH - 88);
  shape(
    ctx,
    [44, 50, 44 + plate, 50, 44 + plate, 126, 44, 126, 44, 50],
    s.land,
    s.ink,
    2.5,
  );
  shape(
    ctx,
    [51, 57, 37 + plate, 57, 37 + plate, 119, 51, 119, 51, 57],
    null,
    s.ink,
    1,
  );
  ctx.fillStyle = s.text;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(title, 44 + plate / 2, 90, plate - 40);
  ctx.letterSpacing = "0px";

  ctx.save();
  ctx.translate(WIDTH - 118, HEIGHT - 118);
  ctx.beginPath();
  ctx.arc(0, 0, 54, 0, Math.PI * 2);
  ctx.fillStyle = s.halo;
  ctx.fill();
  ctx.strokeStyle = s.ink;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 40, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const long = i % 2 === 0 ? 68 : 40;
    ctx.save();
    ctx.rotate((i * Math.PI) / 4);
    shape(ctx, [0, -long, 9, -9, 0, 0, 0, -long], s.ink, s.ink, 1);
    shape(ctx, [0, -long, -9, -9, 0, 0, 0, -long], s.land, s.ink, 1);
    ctx.restore();
  }
  ctx.font = `bold 20px ${FONT}`;
  text(ctx, "N", 0, -82, s);
  ctx.restore();
}

function paper(ctx: Ctx, seed: number, strength: number) {
  const rng = createRng(seed + 7);
  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  for (let i = 0; i < 220; i++) {
    const x = rng() * WIDTH;
    const y = rng() * HEIGHT;
    const r = 20 + rng() * 140;
    const blot = ctx.createRadialGradient(x, y, 0, x, y, r);
    blot.addColorStop(0, `rgba(150,110,60,${0.06 * strength * rng()})`);
    blot.addColorStop(1, "rgba(150,110,60,0)");
    ctx.fillStyle = blot;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 16000; i++) {
    ctx.fillStyle = `rgba(90,60,30,${rng() * 0.16 * strength})`;
    ctx.fillRect(rng() * WIDTH, rng() * HEIGHT, 1 + rng(), 1 + rng());
  }
  const edge = ctx.createRadialGradient(
    WIDTH / 2,
    HEIGHT / 2,
    HEIGHT * 0.45,
    WIDTH / 2,
    HEIGHT / 2,
    WIDTH * 0.62,
  );
  edge.addColorStop(0, "rgba(120,80,40,0)");
  edge.addColorStop(1, `rgba(120,80,40,${0.42 * strength})`);
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.restore();
}

export interface RenderOptions {
  style: StyleId;
  /** Names of places and regions. */
  labels: boolean;
  /** Title plate and compass rose. */
  title: boolean;
  /** Written on the plate instead of the made-up name of the realm. */
  heading?: string;
}

/** Draws the whole map in `WIDTH` x `HEIGHT` units; scale the context for a larger image. */
export function renderRealm(ctx: Ctx, realm: Realm, options: RenderOptions) {
  const s = STYLES[options.style];
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.letterSpacing = "0px";
  ctx.fillStyle = s.sea;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  realm.ripples.forEach((lines, n) => {
    trace(ctx, lines);
    ctx.strokeStyle = `rgba(${s.ripple},${[0.55, 0.3, 0.15][n]})`;
    ctx.lineWidth = 1.4 * s.stroke;
    ctx.stroke();
  });

  trace(ctx, realm.coast);
  ctx.fillStyle = s.land;
  ctx.fill("evenodd");

  ctx.save();
  trace(ctx, realm.coast);
  ctx.clip("evenodd");
  if (s.highWash) {
    trace(ctx, realm.highlands);
    ctx.fillStyle = s.highWash;
    ctx.fill("evenodd");
  }
  if (s.forestWash) {
    trace(ctx, realm.forests);
    ctx.fillStyle = s.forestWash;
    ctx.fill("evenodd");
  }
  ctx.restore();

  for (const river of realm.rivers) {
    ctx.strokeStyle = s.river;
    for (let i = 1; i < river.points.length; i++) {
      ctx.beginPath();
      ctx.moveTo(...river.points[i - 1]!);
      ctx.lineTo(...river.points[i]!);
      ctx.lineWidth = river.widths[i]! * s.riverScale;
      ctx.stroke();
    }
  }

  trace(ctx, realm.coast);
  ctx.strokeStyle = s.ink;
  ctx.lineWidth = 2.2 * s.stroke;
  ctx.stroke();

  for (const road of realm.roads) {
    trace(ctx, [road]);
    ctx.setLineDash([7, 7]);
    ctx.strokeStyle = s.road;
    ctx.lineWidth = 2.2 * s.stroke;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  for (const glyph of realm.glyphs) drawGlyph(ctx, glyph, s);
  for (const site of realm.sites) drawSite(ctx, site, s);
  if (s.texture) paper(ctx, realm.seed, s.texture);

  const taken: Box[] = [
    ...(options.title
      ? [
          { x: 40, y: 40, w: 560, h: 110 },
          { x: WIDTH - 210, y: HEIGHT - 210, w: 180, h: 180 },
        ]
      : []),
    ...realm.sites.map((t) => ({
      x: t.x - 20 * s.scale,
      y: t.y - 36 * s.scale,
      w: 40 * s.scale,
      h: 44 * s.scale,
    })),
  ];
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  for (const site of options.labels ? realm.sites : []) {
    const size = Math.round(
      { capital: 30, city: 23, village: 18, tower: 18, ruins: 18, cave: 18 }[
        site.kind
      ] * s.scale,
    );
    const italic =
      site.kind === "tower" || site.kind === "ruins" || site.kind === "cave";
    ctx.font = `${italic ? "italic " : ""}${site.kind === "capital" || site.kind === "city" ? "bold " : ""}${size}px ${FONT}`;
    const width = ctx.measureText(site.name).width;
    const reach = 22 * s.scale;
    const options = [
      [site.x + reach, site.y - 6],
      [site.x - reach - width, site.y - 6],
      [site.x - width / 2, site.y + reach],
      [site.x - width / 2, site.y - reach - 30 * s.scale],
    ] as const;
    let best: Box | null = null;
    let cost = Infinity;
    for (const [x, y] of options) {
      const box = { x, y: y - size / 2, w: width, h: size };
      const outside =
        x < 34 || x + width > WIDTH - 34 || y > HEIGHT - 40 || y < 40;
      const total = taken.reduce(
        (sum, other) => sum + overlap(box, other),
        outside ? 1e6 : 0,
      );
      if (total < cost) {
        cost = total;
        best = box;
      }
    }
    taken.push(best!);
    text(ctx, site.name, best!.x, best!.y + size / 2, s);
  }

  ctx.textAlign = "center";
  for (const label of options.labels ? realm.labels : []) {
    const size = Math.round(
      (label.kind === "sea" || label.kind === "lake" ? 34 : 24) * s.scale,
    );
    ctx.font = `italic ${size}px ${FONT}`;
    ctx.letterSpacing =
      label.kind === "sea" || label.kind === "lake" ? "6px" : "3px";
    const width = ctx.measureText(label.text).width;
    // Bounding box of the rotated text, so that slanted labels do not collide.
    const bw =
      Math.abs(width * Math.cos(label.angle)) +
      Math.abs(size * Math.sin(label.angle));
    const bh =
      Math.abs(width * Math.sin(label.angle)) +
      Math.abs(size * Math.cos(label.angle));
    let x = label.x;
    let y = label.y;
    let cost = Infinity;
    for (const dx of [0, -50, 50, -100, 100, -160, 160])
      for (const dy of [0, -30, 30, -60, 60, -90, 90]) {
        const cx = Math.max(
          bw / 2 + 34,
          Math.min(WIDTH - bw / 2 - 34, label.x + dx),
        );
        const cy = Math.max(
          bh / 2 + 34,
          Math.min(HEIGHT - bh / 2 - 34, label.y + dy),
        );
        const box = { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
        const total =
          taken.reduce((sum, other) => sum + overlap(box, other), 0) +
          Math.hypot(dx, dy) * 2;
        if (total < cost) {
          cost = total;
          x = cx;
          y = cy;
        }
      }
    taken.push({ x: x - bw / 2, y: y - bh / 2, w: bw, h: bh });
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(label.angle);
    if (label.kind === "sea") {
      ctx.fillStyle = s.seaText;
      ctx.fillText(label.text, 0, 0);
    } else text(ctx, label.text, 0, 0, s);
    ctx.restore();
    ctx.letterSpacing = "0px";
  }

  if (options.title) drawTitle(ctx, options.heading?.trim() || realm.name, s);

  ctx.strokeStyle = s.ink;
  ctx.lineWidth = 16;
  ctx.strokeRect(0, 0, WIDTH, HEIGHT);
  ctx.strokeStyle = s.land;
  ctx.lineWidth = 9;
  ctx.strokeRect(11, 11, WIDTH - 22, HEIGHT - 22);
  ctx.strokeStyle = s.ink;
  ctx.lineWidth = 2;
  ctx.strokeRect(19, 19, WIDTH - 38, HEIGHT - 38);
}
