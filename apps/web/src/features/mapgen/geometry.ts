export type Point = [number, number];

/** Contour lines of a grid at `level`. Points are in grid coordinates. */
export function contour(
  field: Float32Array,
  nx: number,
  ny: number,
  level: number,
): Point[][] {
  const points = new Map<number, Point>();
  const links = new Map<number, number[]>();
  const value = (i: number, j: number) => field[j * nx + i]! - level;

  const edge = (i: number, j: number, vertical: boolean) => {
    const key = (j * nx + i) * 2 + (vertical ? 1 : 0);
    if (!points.has(key)) {
      const a = value(i, j);
      const b = vertical ? value(i, j + 1) : value(i + 1, j);
      const t = a / (a - b);
      points.set(key, vertical ? [i, j + t] : [i + t, j]);
    }
    return key;
  };
  const link = (a: number, b: number) => {
    (links.get(a) ?? links.set(a, []).get(a)!).push(b);
    (links.get(b) ?? links.set(b, []).get(b)!).push(a);
  };

  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const tl = value(i, j) > 0;
      const tr = value(i + 1, j) > 0;
      const br = value(i + 1, j + 1) > 0;
      const bl = value(i, j + 1) > 0;
      const crossed: number[] = [];
      if (tl !== tr) crossed.push(edge(i, j, false));
      if (tr !== br) crossed.push(edge(i + 1, j, true));
      if (br !== bl) crossed.push(edge(i, j + 1, false));
      if (bl !== tl) crossed.push(edge(i, j, true));
      if (crossed.length === 2) link(crossed[0]!, crossed[1]!);
      else if (crossed.length === 4) {
        link(crossed[0]!, tl ? crossed[1]! : crossed[3]!);
        link(crossed[2]!, tl ? crossed[3]! : crossed[1]!);
      }
    }
  }

  const seen = new Set<number>();
  const lines: Point[][] = [];
  // Open lines first, so they are walked from one of their ends.
  const starts = [...links.keys()].sort(
    (a, b) => links.get(a)!.length - links.get(b)!.length,
  );
  for (const start of starts) {
    if (seen.has(start)) continue;
    const line: Point[] = [];
    let current: number | undefined = start;
    let last = start;
    while (current !== undefined) {
      seen.add(current);
      line.push(points.get(current)!);
      last = current;
      current = links.get(current)!.find((next) => !seen.has(next));
    }
    if (line.length > 2 && links.get(last)!.includes(start))
      line.push(line[0]!);
    lines.push(line);
  }
  return lines;
}

export function chaikin(line: Point[], iterations = 2): Point[] {
  let result = line;
  for (let n = 0; n < iterations; n++) {
    if (result.length < 3) return result;
    const next: Point[] = [result[0]!];
    for (let i = 0; i < result.length - 1; i++) {
      const [ax, ay] = result[i]!;
      const [bx, by] = result[i + 1]!;
      next.push(
        [ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25],
        [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75],
      );
    }
    next.push(result[result.length - 1]!);
    result = next;
  }
  return result;
}

export class MinHeap {
  private items: [number, number][] = [];

  get size() {
    return this.items.length;
  }

  push(priority: number, value: number) {
    const items = this.items;
    let i = items.push([priority, value]) - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent]![0] <= priority) break;
      items[i] = items[parent]!;
      i = parent;
    }
    items[i] = [priority, value];
  }

  pop(): number {
    const items = this.items;
    const top = items[0]![1];
    const last = items.pop()!;
    if (items.length > 0) {
      let i = 0;
      for (;;) {
        let child = i * 2 + 1;
        if (child >= items.length) break;
        if (child + 1 < items.length && items[child + 1]![0] < items[child]![0])
          child++;
        if (items[child]![0] >= last[0]) break;
        items[i] = items[child]!;
        i = child;
      }
      items[i] = last;
    }
    return top;
  }
}
