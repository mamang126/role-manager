import { describe, expect, test } from "bun:test";
import { invitationFromRedirect, safeRedirect } from "./redirect";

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

describe("invitationFromRedirect", () => {
  test("extracts the token of an invitation path", () => {
    expect(invitationFromRedirect("/invite/abc_DEF-123")).toBe("abc_DEF-123");
    expect(invitationFromRedirect("/invite/abc?x=1")).toBe("abc");
  });

  test("ignores everything else", () => {
    for (const other of [
      "/rooms/abc",
      "/invite/",
      "//invite/abc",
      "https://evil.example/invite/abc",
      undefined,
    ]) {
      expect(invitationFromRedirect(other)).toBeUndefined();
    }
  });
});
