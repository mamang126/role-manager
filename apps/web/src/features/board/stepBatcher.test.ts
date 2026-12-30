import { describe, expect, test } from "bun:test";
import {
  createStepBatcher,
  STEP_DELAY_MS,
  type StepBatch,
} from "./stepBatcher";

/** A clock the test moves by hand. */
function setup() {
  let now = 0;
  const timers = new Map<number, { at: number; run: () => void }>();
  let next = 1;
  const batches: StepBatch[] = [];
  const batcher = createStepBatcher({
    onFlush: (batch) => batches.push(batch),
    setTimer: (run, ms) => {
      const id = next++;
      timers.set(id, { at: now + ms, run });
      return id;
    },
    clearTimer: (id) => void timers.delete(id as number),
  });
  const advance = (ms: number) => {
    now += ms;
    for (const [id, timer] of [...timers]) {
      if (timer.at <= now) {
        timers.delete(id);
        timer.run();
      }
    }
  };
  return { batcher, batches, advance };
}

const at = (x: number, y = 0) => ({ x, y });

describe("step batcher", () => {
  test("steps closer than the delay become one move: first position to last", () => {
    const { batcher, batches, advance } = setup();
    batcher.step("a", at(0), at(70));
    advance(STEP_DELAY_MS - 1);
    batcher.step("a", at(70), at(140));
    advance(STEP_DELAY_MS - 1);
    batcher.step("a", at(140), at(210));
    expect(batches).toEqual([]);
    advance(STEP_DELAY_MS);
    expect(batches).toEqual([{ tokenId: "a", from: at(0), to: at(210) }]);
  });

  test("a pause longer than the delay makes two moves", () => {
    const { batcher, batches, advance } = setup();
    batcher.step("a", at(0), at(70));
    advance(STEP_DELAY_MS);
    batcher.step("a", at(70), at(140));
    advance(STEP_DELAY_MS);
    expect(batches.map((b) => [b.from.x, b.to.x])).toEqual([
      [0, 70],
      [70, 140],
    ]);
  });

  test("thirty presses in a second send one message, not thirty", () => {
    const { batcher, batches, advance } = setup();
    for (let i = 0; i < 30; i += 1) {
      batcher.step("a", at(i * 70), at((i + 1) * 70));
      advance(33);
    }
    advance(STEP_DELAY_MS);
    expect(batches).toHaveLength(1);
    expect(batches[0]).toEqual({ tokenId: "a", from: at(0), to: at(2100) });
  });

  test("a step of another token sends the first group before starting a new one", () => {
    const { batcher, batches, advance } = setup();
    batcher.step("a", at(0), at(70));
    batcher.step("b", at(500), at(430));
    expect(batches).toEqual([{ tokenId: "a", from: at(0), to: at(70) }]);
    advance(STEP_DELAY_MS);
    expect(batches[1]).toEqual({ tokenId: "b", from: at(500), to: at(430) });
  });

  test("pending says where the group leaves the token", () => {
    const { batcher } = setup();
    expect(batcher.pending()).toBeUndefined();
    batcher.step("a", at(0), at(70));
    batcher.step("a", at(70), at(140));
    expect(batcher.pending()).toEqual({ tokenId: "a", to: at(140) });
  });

  test("steps that cancel out send nothing", () => {
    const { batcher, batches, advance } = setup();
    batcher.step("a", at(0), at(70));
    batcher.step("a", at(70), at(0));
    advance(STEP_DELAY_MS);
    expect(batches).toEqual([]);
    expect(batcher.pending()).toBeUndefined();
  });

  test("flush sends at once, cancel forgets", () => {
    const { batcher, batches, advance } = setup();
    batcher.step("a", at(0), at(70));
    batcher.flush();
    expect(batches).toHaveLength(1);
    advance(STEP_DELAY_MS * 2);
    expect(batches).toHaveLength(1);
    batcher.step("a", at(70), at(140));
    batcher.cancel();
    advance(STEP_DELAY_MS * 2);
    expect(batches).toHaveLength(1);
    expect(batcher.pending()).toBeUndefined();
  });

  test("the default delay is 150 ms", () => {
    expect(STEP_DELAY_MS).toBe(150);
  });
});
