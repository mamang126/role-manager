export type Rng = () => number;

export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(rng: Rng, list: readonly T[]): T {
  return list[Math.floor(rng() * list.length)]!;
}

/** Gradient noise in [-1, 1], with fractal octaves. */
export function createNoise(rng: Rng) {
  const perm = new Uint8Array(512);
  const base = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [base[i], base[j]] = [base[j]!, base[i]!];
  }
  for (let i = 0; i < 512; i++) perm[i] = base[i & 255]!;

  const grad = (h: number, x: number, y: number) => {
    const angle = (h / 256) * Math.PI * 2;
    return Math.cos(angle) * x + Math.sin(angle) * y;
  };
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

  const noise = (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const at = (dx: number, dy: number) =>
      grad(perm[(perm[(xi + dx) & 255]! + yi + dy) & 511]!, xf - dx, yf - dy);
    const u = fade(xf);
    const top = at(0, 0) + u * (at(1, 0) - at(0, 0));
    const bottom = at(0, 1) + u * (at(1, 1) - at(0, 1));
    return (top + fade(yf) * (bottom - top)) * 1.41;
  };

  return (x: number, y: number, octaves = 1) => {
    let sum = 0;
    let amp = 1;
    let total = 0;
    let freq = 1;
    for (let i = 0; i < octaves; i++) {
      sum += noise(x * freq + i * 17.3, y * freq + i * 31.7) * amp;
      total += amp;
      amp *= 0.52;
      freq *= 2.03;
    }
    return sum / total;
  };
}
