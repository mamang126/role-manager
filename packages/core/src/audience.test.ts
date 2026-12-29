import { expect, test } from "bun:test";
import type { Audience } from "./audience";

test("Audience accepts the three audiences", () => {
  const audiences: Audience[] = ["gm", "player", "display"];
  expect(audiences).toHaveLength(3);
});

test("Audience rejects any other value at compile time", () => {
  // @ts-expect-error "admin" is not an audience
  const invalid: Audience = "admin";
  expect(String(invalid)).toBe("admin");
});
