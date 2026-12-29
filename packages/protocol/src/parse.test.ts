import { describe, expect, test } from "bun:test";
import { PROTOCOL_VERSION } from "./messages";
import { parseIncomingMessage } from "./parse";

describe("parseIncomingMessage", () => {
  test("accepts a valid ping", () => {
    expect(parseIncomingMessage('{"type":"ping"}')).toEqual({
      ok: true,
      message: { type: "ping" },
    });
  });

  test("accepts a valid pong", () => {
    expect(parseIncomingMessage('{"type":"pong"}')).toEqual({
      ok: true,
      message: { type: "pong" },
    });
  });

  test("rejects an unknown message type", () => {
    expect(parseIncomingMessage('{"type":"hello"}')).toEqual({
      ok: false,
      reason: "unknown_message",
    });
  });

  test("rejects prototype keys as message types", () => {
    expect(parseIncomingMessage('{"type":"constructor"}')).toEqual({
      ok: false,
      reason: "unknown_message",
    });
    expect(parseIncomingMessage('{"type":"__proto__"}')).toEqual({
      ok: false,
      reason: "unknown_message",
    });
  });

  test("rejects broken JSON", () => {
    expect(parseIncomingMessage('{"type":')).toEqual({
      ok: false,
      reason: "invalid_json",
    });
    expect(parseIncomingMessage("")).toEqual({
      ok: false,
      reason: "invalid_json",
    });
  });

  test("rejects a known type with extra fields", () => {
    expect(parseIncomingMessage('{"type":"ping","extra":1}')).toEqual({
      ok: false,
      reason: "invalid_message",
    });
  });

  test("rejects JSON that is not an object", () => {
    expect(parseIncomingMessage("null")).toEqual({
      ok: false,
      reason: "invalid_message",
    });
    expect(parseIncomingMessage("[]")).toEqual({
      ok: false,
      reason: "invalid_message",
    });
    expect(parseIncomingMessage("42")).toEqual({
      ok: false,
      reason: "invalid_message",
    });
  });

  test("rejects an object without a string type", () => {
    expect(parseIncomingMessage('{"type":1}')).toEqual({
      ok: false,
      reason: "unknown_message",
    });
    expect(parseIncomingMessage("{}")).toEqual({
      ok: false,
      reason: "unknown_message",
    });
  });
});

test("protocol version is 1", () => {
  expect(PROTOCOL_VERSION).toBe(1);
});
