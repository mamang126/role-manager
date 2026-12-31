import { measureMoves, summarize } from "./latency-harness";

/*
 * F4-14: time from the game master sending `token.move` to the player and the screen
 * receiving it, on real WebSockets against a real server in this process.
 * Run with `bun run apps/server/src/latency.bench.ts`. Localhost: no real network.
 */

const MOVES = 300;

// A few unmeasured moves first, so JIT and caches do not count.
await measureMoves(20);
const result = await measureMoves(MOVES);

const fmt = (n: number) => n.toFixed(2).padStart(7);
for (const [name, samples] of [
  ["player ", result.player],
  ["display", result.display],
] as const) {
  const s = summarize(samples);
  console.log(
    `${name} n=${s.count}  p50=${fmt(s.p50)} ms  p95=${fmt(s.p95)} ms  p99=${fmt(s.p99)} ms  max=${fmt(s.max)} ms`,
  );
}
console.log("Localhost only: measure again on the real LAN with a tablet.");
