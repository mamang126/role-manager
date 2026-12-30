import RAPIER from "@dimforge/rapier3d-compat";
import type { StageDie } from "../stage";
import { dot, faceNormal, solidOf, type DieShape, type Vec } from "./geometry";

/*
 * The throw is simulated whole before showing it (arquitectura.md, «Resultado»): we see
 * which face ends up on top and write the server's result there. What is then played back is
 * the recording, so a die is never corrected in sight.
 */

export type Quat = [number, number, number, number];

export interface Pose {
  position: Vec;
  rotation: Quat;
}

export interface BodySpec {
  shape: DieShape;
  /** Text of each mark: per face, except on the d4, where it is per corner. */
  labels: string[];
}

export interface Recording {
  bodies: BodySpec[];
  /** One entry per frame at 60 per second, with a pose per body. */
  frames: Pose[][];
}

export const FRAME_SECONDS = 1 / 60;
/** Half width and depth of the tray. */
export const TRAY = { x: 5, z: 3.5 };

const MAX_FRAMES = 420;
const MAX_BODIES = 12;
const ATTEMPTS = 30;
/** How straight a die must rest: cosine of the tilt. */
const FLAT = 0.999;

export function rotate(v: Vec, [x, y, z, w]: Quat): Vec {
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [
    v[0] + w * tx + (y * tz - z * ty),
    v[1] + w * ty + (z * tx - x * tz),
    v[2] + w * tz + (x * ty - y * tx),
  ];
}

/**
 * The mark that reads as the result (face, or corner on a d4) and how straight it is:
 * 1 when the die lies flat.
 */
export function reading(shape: DieShape, rotation: Quat) {
  const solid = solidOf(shape);
  const up: Vec = [0, 1, 0];
  const height = (direction: Vec) => dot(rotate(direction, rotation), up);
  if (shape === 4) {
    // Flat means one face down; the number read is at the corner opposite to it.
    const directions = solid.vertices.map((v) => {
      const length = Math.hypot(...v);
      return height([v[0] / length, v[1] / length, v[2] / length]);
    });
    const best = Math.max(...directions);
    return { mark: directions.indexOf(best), flatness: best };
  }
  const heights = solid.faces.map((_, i) => height(faceNormal(solid, i)));
  const best = Math.max(...heights);
  return { mark: heights.indexOf(best), flatness: best };
}

/** A small repeatable generator: the same seed gives the same throw. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Planned {
  shape: DieShape;
  /** What must be read. */
  target: string;
  marks: string[];
}

const numbers = (n: number) => Array.from({ length: n }, (_, i) => `${i + 1}`);

/** A d100 is two ten-sided dice: tens (00–90) and units (0–9); 100 reads «00» and «0». */
export function planDice(dice: readonly StageDie[]): Planned[] {
  return dice.flatMap((die): Planned[] => {
    if (die.faces === 100) {
      const tens = Math.floor((die.value % 100) / 10);
      return [
        {
          shape: 10,
          target: `${tens}0`,
          marks: Array.from({ length: 10 }, (_, i) => `${i}0`),
        },
        {
          shape: 10,
          target: `${die.value % 10}`,
          marks: Array.from({ length: 10 }, (_, i) => `${i}`),
        },
      ];
    }
    const shape = die.faces as DieShape;
    return [{ shape, target: `${die.value}`, marks: numbers(die.faces) }];
  });
}

/** Whether this many dice can be shown in the tray. */
export const fits = (dice: readonly StageDie[]) =>
  planDice(dice).length <= MAX_BODIES;

let ready: Promise<void> | undefined;
export const loadPhysics = () => (ready ??= RAPIER.init());

interface Attempt {
  frames: Pose[][];
  flat: boolean;
}

function attempt(
  plan: readonly Planned[],
  seed: number,
  strength: number,
): Attempt {
  const next = random(seed);
  const between = (min: number, max: number) => min + next() * (max - min);
  const world = new RAPIER.World({ x: 0, y: -40, z: 0 });
  world.timestep = FRAME_SECONDS;
  const wall = (x: number, y: number, z: number, at: Vec) =>
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(x, y, z)
        .setTranslation(...at)
        .setRestitution(0.3)
        .setFriction(0.6),
    );
  wall(TRAY.x + 1, 1, TRAY.z + 1, [0, -1, 0]);
  wall(1, 10, TRAY.z + 1, [-TRAY.x - 1, 10, 0]);
  wall(1, 10, TRAY.z + 1, [TRAY.x + 1, 10, 0]);
  wall(TRAY.x + 1, 10, 1, [0, 10, -TRAY.z - 1]);
  wall(TRAY.x + 1, 10, 1, [0, 10, TRAY.z + 1]);

  const columns = Math.ceil(Math.sqrt(plan.length * 2));
  const bodies = plan.map(({ shape }, i) => {
    // A random orientation, uniformly over all of them.
    const [u, v, w] = [next(), next() * 2 * Math.PI, next() * 2 * Math.PI];
    const rotation = {
      x: Math.sqrt(1 - u) * Math.sin(v),
      y: Math.sqrt(1 - u) * Math.cos(v),
      z: Math.sqrt(u) * Math.sin(w),
      w: Math.sqrt(u) * Math.cos(w),
    };
    // They come in from the near side, side by side.
    const x = ((i % columns) - (columns - 1) / 2) * 2.4;
    const row = Math.floor(i / columns);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, 2.5 + row * 2.4, TRAY.z - 1.3)
        .setRotation(rotation)
        .setLinvel(
          between(-3, 3),
          between(0, 4) * strength,
          -between(7, 12) * strength,
        )
        .setAngvel({
          x: between(-18, 18) * strength,
          y: between(-18, 18) * strength,
          z: between(-18, 18) * strength,
        })
        .setCcdEnabled(true),
    );
    const points = new Float32Array(solidOf(shape).vertices.flat());
    world.createCollider(
      RAPIER.ColliderDesc.convexHull(points)!
        .setRestitution(0.3)
        .setFriction(0.5),
      body,
    );
    return body;
  });

  const frames: Pose[][] = [];
  for (let frame = 0; frame < MAX_FRAMES; frame++) {
    world.step();
    frames.push(
      bodies.map((body) => {
        const t = body.translation();
        const r = body.rotation();
        return {
          position: [t.x, t.y, t.z],
          rotation: [r.x, r.y, r.z, r.w],
        };
      }),
    );
    if (bodies.every((body) => body.isSleeping())) break;
  }
  const flat = frames.at(-1)!.every(
    (pose, i) =>
      reading(plan[i]!.shape, pose.rotation).flatness > FLAT &&
      // Lying on the floor, not on top of another die.
      pose.position[1] < 1.3 &&
      bodies[i]!.isSleeping(),
  );
  world.free();
  return { frames, flat };
}

/** Throws the dice so that each one ends showing its value. Call `loadPhysics` first. */
export function simulate(
  dice: readonly StageDie[],
  seed: number,
  strength = 1,
): Recording {
  const plan = planDice(dice);
  let result = attempt(plan, seed, strength);
  // A die leaning on a wall or on another one: throw again, before anyone sees it.
  for (let n = 1; !result.flat && n < ATTEMPTS; n++) {
    result = attempt(plan, seed + n * 0x9e3779b9, strength);
  }
  if (!result.flat) throw new Error("The dice did not settle");
  const final = result.frames.at(-1)!;
  const bodies = plan.map(({ shape, target, marks }, i): BodySpec => {
    const { mark } = reading(shape, final[i]!.rotation);
    const labels = [...marks];
    const from = labels.indexOf(target);
    // Turn the numbering: the wanted number goes where the die landed.
    [labels[from], labels[mark]] = [labels[mark]!, labels[from]!];
    return { shape, labels };
  });
  return { bodies, frames: result.frames };
}
