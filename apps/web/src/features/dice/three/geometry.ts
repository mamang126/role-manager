/*
 * The shapes of the dice as plain numbers, shared by the physics and the drawing. Each die
 * is a convex solid: its corners and its faces (corner indices, counter-clockwise seen from
 * outside). No three.js here, so it can be tested anywhere.
 */

export type Vec = [number, number, number];

export type DieShape = 4 | 6 | 8 | 10 | 12 | 20;

export interface Solid {
  vertices: Vec[];
  faces: number[][];
}

export const add = (a: Vec, b: Vec): Vec => [
  a[0] + b[0],
  a[1] + b[1],
  a[2] + b[2],
];
export const sub = (a: Vec, b: Vec): Vec => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
export const scale = (a: Vec, s: number): Vec => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const normalize = (a: Vec): Vec => scale(a, 1 / Math.hypot(...a));

export function centroid(points: readonly Vec[]): Vec {
  return scale(
    points.reduce<Vec>((sum, p) => add(sum, p), [0, 0, 0]),
    1 / points.length,
  );
}

/** Outward normal of a face of a solid centred on the origin. */
export function faceNormal(solid: Solid, face: number): Vec {
  const [a, b, c] = solid.faces[face]!.map((i) => solid.vertices[i]!);
  const normal = normalize(cross(sub(b!, a!), sub(c!, a!)));
  // The middle of a kite is not straight out from the centre: only the side is taken.
  return dot(normal, a!) < 0 ? scale(normal, -1) : normal;
}

/** Orders the corners of a face counter-clockwise around its outward direction. */
function ordered(vertices: Vec[], face: number[]): number[] {
  const center = centroid(face.map((i) => vertices[i]!));
  const normal = normalize(center);
  const u = normalize(sub(vertices[face[0]!]!, center));
  const v = cross(normal, u);
  const angle = (i: number) => {
    const d = sub(vertices[i]!, center);
    return Math.atan2(dot(d, v), dot(d, u));
  };
  return [...face].sort((a, b) => angle(a) - angle(b));
}

/**
 * Faces of a solid from the directions they look at: each face holds the corners that go
 * furthest that way.
 */
function fromDirections(vertices: Vec[], directions: Vec[]): Solid {
  const faces = directions.map((d) => {
    const far = Math.max(...vertices.map((v) => dot(v, d)));
    const face = vertices.flatMap((v, i) =>
      dot(v, d) > far - 1e-6 ? [i] : [],
    );
    return ordered(vertices, face);
  });
  return { vertices, faces };
}

const signs = [-1, 1] as const;
const PHI = (1 + Math.sqrt(5)) / 2;

const cube = (): Vec[] =>
  signs.flatMap((x) => signs.flatMap((y) => signs.map((z): Vec => [x, y, z])));
const axes = (): Vec[] =>
  signs.flatMap((s): Vec[] => [
    [s, 0, 0],
    [0, s, 0],
    [0, 0, s],
  ]);
/** The twelve corners of an icosahedron. */
const icosahedron = (): Vec[] =>
  signs.flatMap((a) =>
    signs.flatMap((b): Vec[] => [
      [0, a, b * PHI],
      [a, b * PHI, 0],
      [b * PHI, 0, a],
    ]),
  );
/** Corners of the dodecahedron dual to that icosahedron. */
const dodecahedron = (): Vec[] => [
  ...cube(),
  ...signs.flatMap((a) =>
    signs.flatMap((b): Vec[] => [
      [0, a * PHI, b / PHI],
      [a * PHI, b / PHI, 0],
      [b / PHI, 0, a * PHI],
    ]),
  ),
];

function trapezohedron(): Solid {
  // The height of the tips that makes every kite flat.
  const c = Math.cos(Math.PI / 5);
  const ring = 0.105;
  const tip = (ring * (1 + c)) / (1 - c);
  const vertices: Vec[] = Array.from({ length: 10 }, (_, i) => [
    Math.cos((i * Math.PI) / 5),
    i % 2 === 0 ? ring : -ring,
    Math.sin((i * Math.PI) / 5),
  ]);
  vertices.push([0, tip, 0], [0, -tip, 0]);
  const at = (i: number) => i % 10;
  const faces = Array.from({ length: 10 }, (_, i) => {
    const apex = i % 2 === 0 ? 10 : 11;
    return ordered(vertices, [apex, at(i), at(i + 1), at(i + 2)]);
  });
  return { vertices, faces };
}

/** Size of each die on the table: the radius of its furthest corner. */
const RADIUS: Record<DieShape, number> = {
  4: 1.25,
  6: 1.05,
  8: 1.15,
  10: 1.1,
  12: 1.05,
  20: 1.15,
};

const sized = (solid: Solid, radius: number): Solid => {
  const far = Math.max(...solid.vertices.map((v) => Math.hypot(...v)));
  return {
    faces: solid.faces,
    vertices: solid.vertices.map((v) => scale(v, radius / far)),
  };
};

const BUILDERS: Record<DieShape, () => Solid> = {
  4: () => {
    const corners: Vec[] = [
      [1, 1, 1],
      [1, -1, -1],
      [-1, 1, -1],
      [-1, -1, 1],
    ];
    // Each face looks away from one corner.
    return fromDirections(
      corners,
      corners.map((c) => scale(c, -1)),
    );
  },
  6: () => fromDirections(cube(), axes()),
  8: () => fromDirections(axes(), cube()),
  10: trapezohedron,
  12: () => fromDirections(dodecahedron(), icosahedron()),
  20: () => fromDirections(icosahedron(), dodecahedron()),
};

const cache = new Map<DieShape, Solid>();

export function solidOf(shape: DieShape): Solid {
  let solid = cache.get(shape);
  if (!solid) {
    solid = sized(BUILDERS[shape](), RADIUS[shape]);
    cache.set(shape, solid);
  }
  return solid;
}
