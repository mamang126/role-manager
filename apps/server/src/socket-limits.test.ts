import { describe, expect, test } from "bun:test";
import {
  CLOSE_CODES,
  MAX_DROPPED_PER_SECOND,
  MAX_MESSAGE_BYTES,
  MAX_MESSAGES_PER_SECOND,
} from "@role-manager/protocol";
import { createConnectionRegistry } from "./connections";
import {
  createDragThrottle,
  createMessageLimiter,
  DRAG_INTERVAL_MS,
  isTooBig,
} from "./socket-limits";

describe("message limiter", () => {
  test("accepts a second's worth, drops the rest, closes on a flood, starts again each second", () => {
    let now = 0;
    const limiter = createMessageLimiter({ now: () => now });
    const verdicts = Array.from(
      { length: MAX_MESSAGES_PER_SECOND + MAX_DROPPED_PER_SECOND + 1 },
      () => limiter.hit(),
    );
    expect(verdicts.filter((v) => v === "accept")).toHaveLength(
      MAX_MESSAGES_PER_SECOND,
    );
    expect(verdicts.filter((v) => v === "drop")).toHaveLength(
      MAX_DROPPED_PER_SECOND,
    );
    expect(verdicts.at(-1)).toBe("close");
    now += 999;
    expect(limiter.hit()).toBe("close");
    now += 1;
    expect(limiter.hit()).toBe("accept");
  });

  test("size is measured in UTF-8 bytes, binary frames included", () => {
    expect(isTooBig("a".repeat(MAX_MESSAGE_BYTES))).toBe(false);
    expect(isTooBig("a".repeat(MAX_MESSAGE_BYTES + 1))).toBe(true);
    // «ñ» is two bytes: half as many characters already exceed the limit.
    expect(isTooBig("ñ".repeat(MAX_MESSAGE_BYTES / 2 + 1))).toBe(true);
    expect(isTooBig(new ArrayBuffer(MAX_MESSAGE_BYTES + 1))).toBe(true);
  });
});

describe("drag throttle", () => {
  test("one per token every interval; other tokens are independent", () => {
    let now = 0;
    const drags = createDragThrottle(() => now);
    expect(drags.allow("s", "a")).toBe(true);
    expect(drags.allow("s", "a")).toBe(false);
    expect(drags.allow("s", "b")).toBe(true);
    now += DRAG_INTERVAL_MS - 1;
    expect(drags.allow("s", "a")).toBe(false);
    now += 1;
    expect(drags.allow("s", "a")).toBe(true);
  });
});

describe("connection registry", () => {
  const socket = () => {
    const closed: [number | undefined, string | undefined][] = [];
    return {
      closed,
      close: (code?: number, reason?: string) => closed.push([code, reason]),
    };
  };

  test("closes by session, by user and by display, and nothing else", () => {
    const registry = createConnectionRegistry();
    const a1 = socket();
    const a2 = socket();
    const b = socket();
    const tv = socket();
    registry.add(a1, { kind: "user", userId: "ana", sessionId: "s1" });
    registry.add(a2, { kind: "user", userId: "ana", sessionId: "s2" });
    registry.add(b, { kind: "user", userId: "bea", sessionId: "s3" });
    registry.add(tv, { kind: "display", displayId: "d1", roomId: "r1" });
    expect(registry.count("ana")).toBe(2);

    expect(registry.closeSession("s1")).toBe(1);
    expect(a1.closed).toEqual([[CLOSE_CODES.sessionEnded, "signed_out"]]);
    expect(a2.closed).toEqual([]);
    expect(registry.count("ana")).toBe(1);

    expect(registry.closeDisplay("d1")).toBe(1);
    expect(tv.closed).toEqual([[CLOSE_CODES.forbidden, "display_revoked"]]);

    expect(registry.closeUser("ana")).toBe(1);
    expect(a2.closed).toEqual([[CLOSE_CODES.forbidden, "account_disabled"]]);
    expect(b.closed).toEqual([]);
    expect(registry.count("bea")).toBe(1);
  });

  test("a forgotten socket is not closed", () => {
    const registry = createConnectionRegistry();
    const a = socket();
    const forget = registry.add(a, {
      kind: "user",
      userId: "ana",
      sessionId: "s1",
    });
    forget();
    expect(registry.closeUser("ana")).toBe(0);
    expect(a.closed).toEqual([]);
  });
});
