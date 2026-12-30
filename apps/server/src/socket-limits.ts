import {
  MAX_DRAGS_PER_SECOND,
  MAX_DROPPED_PER_SECOND,
  MAX_MESSAGE_BYTES,
  MAX_MESSAGES_PER_SECOND,
} from "@role-manager/protocol";

/*
 * Limits for what one socket may send (values in `packages/protocol`, so the client can
 * respect them). Every frame counts, valid or not, text or binary: a client cannot
 * spend the server's time on garbage for free.
 */

/** What to do with an incoming frame. */
export type FrameVerdict = "accept" | "drop" | "close";

export interface MessageLimiterOptions {
  perSecond: number;
  maxDroppedPerSecond: number;
  now: () => number;
}

/** Counts frames in one-second windows. Over `perSecond` they are dropped; past `maxDroppedPerSecond` drops, the socket is closed. */
export function createMessageLimiter(
  options: Partial<MessageLimiterOptions> = {},
) {
  const perSecond = options.perSecond ?? MAX_MESSAGES_PER_SECOND;
  const maxDropped = options.maxDroppedPerSecond ?? MAX_DROPPED_PER_SECOND;
  const now = options.now ?? Date.now;
  let windowStart = Number.NEGATIVE_INFINITY;
  let accepted = 0;
  let dropped = 0;
  return {
    hit(): FrameVerdict {
      const t = now();
      if (t - windowStart >= 1000) {
        windowStart = t;
        accepted = 0;
        dropped = 0;
      }
      if (accepted < perSecond) {
        accepted += 1;
        return "accept";
      }
      dropped += 1;
      return dropped > maxDropped ? "close" : "drop";
    },
  };
}

export type MessageLimiter = ReturnType<typeof createMessageLimiter>;

/** Size of a frame in bytes as it came over the wire. */
export function frameBytes(data: unknown): number {
  if (typeof data === "string") return Buffer.byteLength(data, "utf8");
  if (data instanceof ArrayBuffer) return data.byteLength;
  if (ArrayBuffer.isView(data)) return data.byteLength;
  if (data instanceof Blob) return data.size;
  return 0;
}

export const isTooBig = (data: unknown) => frameBytes(data) > MAX_MESSAGE_BYTES;

/** Shortest time between two relayed drags of one token by one sender. */
export const DRAG_INTERVAL_MS = 1000 / MAX_DRAGS_PER_SECOND;

/** Drags of one sender: lets one through per token every `DRAG_INTERVAL_MS`, drops the rest. */
export function createDragThrottle(now: () => number = Date.now) {
  const last = new Map<string, number>();
  return {
    allow(sceneId: string, tokenId: string): boolean {
      const key = `${sceneId}\u0000${tokenId}`;
      const t = now();
      const previous = last.get(key);
      if (previous !== undefined && t - previous < DRAG_INTERVAL_MS) {
        return false;
      }
      // Bounded: a scene holds at most a few hundred tokens; forget everything past that.
      if (last.size > 1000) last.clear();
      last.set(key, t);
      return true;
    },
  };
}

export type DragThrottle = ReturnType<typeof createDragThrottle>;
