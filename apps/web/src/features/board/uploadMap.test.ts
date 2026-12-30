import { describe, expect, test } from "bun:test";
import { MAP_ACCEPT, uploadErrorKey } from "./uploadMap";

describe("map upload errors", () => {
  test("the reason from the server picks the message", () => {
    expect(uploadErrorKey(413, { error: "too_large_dimensions" })).toBe(
      "too_large_dimensions",
    );
    expect(uploadErrorKey(415, { error: "unsupported_format" })).toBe(
      "unsupported_format",
    );
    expect(uploadErrorKey(400, { error: "corrupt" })).toBe("corrupt");
    expect(uploadErrorKey(413, { error: "too_many_frames" })).toBe(
      "too_many_frames",
    );
  });

  test("without a known reason the status decides, and a 404 is nothing special", () => {
    expect(uploadErrorKey(413, undefined)).toBe("too_large_file");
    expect(uploadErrorKey(415, {})).toBe("unsupported_format");
    expect(uploadErrorKey(403, null)).toBe("forbidden");
    expect(uploadErrorKey(404, { error: "not_found" })).toBe("generic");
    expect(uploadErrorKey(500, { error: "boom" })).toBe("generic");
  });

  test("the picker offers the four formats and not SVG", () => {
    expect(MAP_ACCEPT.split(",").sort()).toEqual([
      "image/gif",
      "image/jpeg",
      "image/png",
      "image/webp",
    ]);
  });
});
