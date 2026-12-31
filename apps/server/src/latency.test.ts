import { expect, test } from "bun:test";
import { measureMoves, summarize } from "./latency-harness";

/*
 * F4-14: the move-to-screen time stays under 200 ms at the 95th percentile. Localhost, on
 * real WebSockets; a smaller sample than `latency.bench.ts`. It says nothing about a real
 * LAN: that is measured by hand.
 */

const LIMIT_MS = 200;

test("p95 from a token move to the player and the screen is under 200 ms", async () => {
  await measureMoves(10); // warm-up
  const result = await measureMoves(50);
  const player = summarize(result.player);
  const display = summarize(result.display);
  console.info(
    `latency (50 moves, localhost): player p50=${player.p50.toFixed(1)} p95=${player.p95.toFixed(1)} max=${player.max.toFixed(1)} ms; ` +
      `display p50=${display.p50.toFixed(1)} p95=${display.p95.toFixed(1)} max=${display.max.toFixed(1)} ms`,
  );
  expect(player.count).toBe(50);
  expect(player.p95).toBeLessThan(LIMIT_MS);
  expect(display.p95).toBeLessThan(LIMIT_MS);
}, 60_000);
