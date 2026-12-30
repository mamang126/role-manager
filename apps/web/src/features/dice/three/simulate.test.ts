import { beforeAll, describe, expect, test } from "bun:test";
import { centroid, dot, faceNormal, solidOf, sub } from "./geometry";
import { loadPhysics, planDice, reading, simulate } from "./simulate";

beforeAll(loadPhysics);

const SHAPES = [4, 6, 8, 10, 12, 20] as const;

describe("shapes", () => {
  test.each(SHAPES)("the d%i is a closed solid with flat faces", (shape) => {
    const solid = solidOf(shape);
    expect(solid.faces).toHaveLength(shape);
    let edges = 0;
    solid.faces.forEach((face, i) => {
      const points = face.map((v) => solid.vertices[v]!);
      const center = centroid(points);
      const normal = faceNormal(solid, i);
      for (const p of points) {
        expect(Math.abs(dot(sub(p, center), normal))).toBeLessThan(1e-6);
      }
      edges += face.length;
    });
    // Euler: corners - edges + faces = 2.
    expect(solid.vertices.length - edges / 2 + solid.faces.length).toBe(2);
  });
});

describe("throws", () => {
  // F3-15: 200 throws per die end with the right face up and none on an edge.
  test.each([4, 6, 8, 10, 12, 20, 100])(
    "200 throws of a d%i show the server's result",
    (faces) => {
      for (let i = 0; i < 200; i++) {
        const value = (i % faces) + 1;
        const die = { faces, value, kept: true };
        const recording = simulate([die], i * 7919 + faces);
        const final = recording.frames.at(-1)!;
        const read = recording.bodies.map((body, b) => {
          const { mark, flatness } = reading(body.shape, final[b]!.rotation);
          expect(flatness).toBeGreaterThan(0.999);
          return body.labels[mark]!;
        });
        const expected = planDice([die]).map((p) => p.target);
        expect(read).toEqual(expected);
        for (const body of recording.bodies) {
          expect(new Set(body.labels).size).toBe(body.labels.length);
        }
      }
    },
    60_000,
  );

  test("several dice settle together", () => {
    const dice = [3, 6, 20, 1].map((value) => ({
      faces: 20,
      value,
      kept: true,
    }));
    for (let seed = 0; seed < 20; seed++) {
      const recording = simulate(dice, seed);
      const final = recording.frames.at(-1)!;
      const read = recording.bodies.map(
        (body, b) => body.labels[reading(body.shape, final[b]!.rotation).mark],
      );
      expect(read).toEqual(["3", "6", "20", "1"]);
    }
  });

  test("a d100 reads as tens and units", () => {
    const targets = (value: number) =>
      planDice([{ faces: 100, value, kept: true }]).map((p) => p.target);
    expect(targets(100)).toEqual(["00", "0"]);
    expect(targets(7)).toEqual(["00", "7"]);
    expect(targets(40)).toEqual(["40", "0"]);
  });
});
