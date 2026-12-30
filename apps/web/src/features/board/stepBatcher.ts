import type { Point } from "./view";

/*
 * Keyboard steps that arrive fast become one move (F4-8). Every key press shows its step at
 * once, but the server is only told where the token ended up, after `delayMs` without a key.
 * Holding an arrow therefore sends one `token.move`, not thirty, and the server's limit of
 * messages per second is never in play. Pure: the timers are injected.
 */

export const STEP_DELAY_MS = 150;

export interface StepBatch {
  tokenId: string;
  /** Where the token was before the first step of the group. */
  from: Point;
  /** Where the last step left it. */
  to: Point;
}

export interface StepBatcherOptions {
  delayMs?: number;
  /** One call per group. Not called if the steps cancel out. */
  onFlush: (batch: StepBatch) => void;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export interface StepBatcher {
  /**
   * A step of `tokenId`, from `current` (where it is drawn now) to `next`. A step of another
   * token sends the group before it first.
   */
  step(tokenId: string, current: Point, next: Point): void;
  /** Where the group in progress leaves the token, if there is one. */
  pending(): { tokenId: string; to: Point } | undefined;
  /** Sends the group now (focus left, key released for good). */
  flush(): void;
  /** Forgets the group without sending it. */
  cancel(): void;
}

export function createStepBatcher(options: StepBatcherOptions): StepBatcher {
  const {
    delayMs = STEP_DELAY_MS,
    onFlush,
    setTimer = (cb, ms) => setTimeout(cb, ms),
    clearTimer = (handle) => clearTimeout(handle as number),
  } = options;
  let group: StepBatch | undefined;
  let timer: unknown;

  const stopTimer = () => {
    if (timer !== undefined) clearTimer(timer);
    timer = undefined;
  };

  function flush() {
    stopTimer();
    const done = group;
    group = undefined;
    if (done && (done.from.x !== done.to.x || done.from.y !== done.to.y)) {
      onFlush(done);
    }
  }

  return {
    step(tokenId, current, next) {
      if (group && group.tokenId !== tokenId) flush();
      group = group
        ? { ...group, to: next }
        : { tokenId, from: current, to: next };
      stopTimer();
      timer = setTimer(flush, delayMs);
    },
    pending: () =>
      group ? { tokenId: group.tokenId, to: group.to } : undefined,
    flush,
    cancel() {
      stopTimer();
      group = undefined;
    },
  };
}
