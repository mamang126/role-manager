import { describe, expect, test } from "bun:test";
import { safeRedirect } from "./redirect";

describe("safeRedirect", () => {
  test("keeps paths of this site, with query and hash", () => {
    expect(safeRedirect("/rooms/abc")).toBe("/rooms/abc");
    expect(safeRedirect("/invite/xyz?a=1#top")).toBe("/invite/xyz?a=1#top");
    expect(safeRedirect("/")).toBe("/");
  });

  test("refuses anything that could leave the site", () => {
    for (const bad of [
      "//evil.example",
      "//evil.example/path",
      "/\\evil.example",
      "\\\\evil.example",
      "https://evil.example",
      "http://evil.example/rooms",
      "javascript:alert(1)",
      "evil.example",
      "rooms",
      "/\t/evil.example",
      "/\n/evil.example",
      "",
    ]) {
      expect(safeRedirect(bad)).toBe("/");
    }
  });

  test("refuses things that are not strings", () => {
    expect(safeRedirect(undefined)).toBe("/");
    expect(safeRedirect(42)).toBe("/");
    expect(safeRedirect(["/a"])).toBe("/");
    expect(safeRedirect(null)).toBe("/");
  });

  test("uses the fallback given", () => {
    expect(safeRedirect("//x", "/rooms")).toBe("/rooms");
  });
});
