import { describe, expect, test } from "bun:test";
import { ClockSync, sampleFromReply } from "./clock";
import { distance, zoomAround, clampScale } from "./view";
import { parseLabServerMessage } from "./messages";

describe("clock", () => {
  test("estimates rtt and offset from a request/answer pair", () => {
    // Device sends at 1000, server answers at 1040 (its clock is 500 ms ahead), device gets it at 1060.
    const s = sampleFromReply({ clientTime: 1000, serverTime: 1540 }, 1060);
    expect(s.rtt).toBe(60);
    expect(s.offset).toBe(1540 - (1000 + 30));
  });

  test("uses the sample with the smallest rtt", () => {
    const sync = new ClockSync(10);
    sync.add({ rtt: 80, offset: 5 });
    sync.add({ rtt: 20, offset: 7 });
    sync.add({ rtt: 50, offset: 9 });
    expect(sync.best()).toEqual({ rtt: 20, offset: 7 });
    expect(sync.serverNow(100)).toBe(107);
  });

  test("forgets samples beyond its window", () => {
    const sync = new ClockSync(2);
    sync.add({ rtt: 1, offset: 1 });
    sync.add({ rtt: 30, offset: 2 });
    sync.add({ rtt: 40, offset: 3 });
    expect(sync.best()).toEqual({ rtt: 30, offset: 2 });
    expect(new ClockSync().serverNow(0)).toBeNull();
  });
});

describe("messages", () => {
  test("accepts relayed moves and clock answers only", () => {
    expect(
      parseLabServerMessage(
        '{"type":"lab.moved","id":1,"x":2,"y":3,"serverTime":4}',
      ),
    ).not.toBeNull();
    expect(
      parseLabServerMessage(
        '{"type":"lab.clock","clientTime":1,"serverTime":2}',
      ),
    ).not.toBeNull();
    expect(
      parseLabServerMessage(
        '{"type":"lab.moved","id":41,"x":2,"y":3,"serverTime":4}',
      ),
    ).toBeNull();
    expect(parseLabServerMessage('{"type":"pong"}')).toBeNull();
    expect(parseLabServerMessage(new ArrayBuffer(1))).toBeNull();
  });
});

describe("view", () => {
  test("zoom keeps the point under the pinch center fixed", () => {
    const view = { x: 0, y: 0, scale: 1 };
    const center = { x: 400, y: 300 };
    const next = zoomAround(view, center, 2);
    // Map point under the center before zoom: (400,300). After zoom it must still be at (400,300).
    expect((center.x - next.x) / next.scale).toBe(400);
    expect((center.y - next.y) / next.scale).toBe(300);
  });

  test("scale is clamped", () => {
    expect(clampScale(10)).toBe(3);
    expect(clampScale(0.01)).toBe(0.2);
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });
});
