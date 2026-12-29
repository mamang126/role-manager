import { describe, expect, test } from "bun:test";
import { isLabOrigin } from "./origin";
import { parseLabIncoming } from "./messages";

describe("isLabOrigin", () => {
  test("accepts a LAN origin that matches the Host header", () => {
    expect(isLabOrigin("http://192.168.1.20:5173", "192.168.1.20:5173")).toBe(
      true,
    );
  });

  test("rejects a foreign origin", () => {
    expect(isLabOrigin("http://evil.example", "192.168.1.20:5173")).toBe(false);
  });

  test("rejects missing headers and broken origins", () => {
    expect(isLabOrigin(undefined, "localhost:5173")).toBe(false);
    expect(isLabOrigin("http://localhost:5173", undefined)).toBe(false);
    expect(isLabOrigin("not a url", "localhost:5173")).toBe(false);
  });
});

describe("parseLabIncoming", () => {
  test("accepts a valid move and clock request", () => {
    expect(
      parseLabIncoming('{"type":"lab.move","id":3,"x":10,"y":20}'),
    ).toEqual({
      type: "lab.move",
      id: 3,
      x: 10,
      y: 20,
    });
    expect(parseLabIncoming('{"type":"lab.clock","clientTime":1}')).toEqual({
      type: "lab.clock",
      clientTime: 1,
    });
  });

  test("rejects out-of-range and extra fields", () => {
    expect(
      parseLabIncoming('{"type":"lab.move","id":40,"x":0,"y":0}'),
    ).toBeNull();
    expect(
      parseLabIncoming('{"type":"lab.move","id":1,"x":4001,"y":0}'),
    ).toBeNull();
    expect(
      parseLabIncoming('{"type":"lab.move","id":1,"x":1,"y":1,"z":1}'),
    ).toBeNull();
  });

  test("rejects broken JSON and other types, and does not accept /ws messages", () => {
    expect(parseLabIncoming("{")).toBeNull();
    expect(parseLabIncoming('{"type":"ping"}')).toBeNull();
    expect(
      parseLabIncoming(
        '{"type":"lab.moved","id":1,"x":1,"y":1,"serverTime":1}',
      ),
    ).toBeNull();
  });
});
