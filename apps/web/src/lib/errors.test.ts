import { describe, expect, test } from "bun:test";
import type { TFunction } from "i18next";
import { errorText } from "./errors";

// `t` returns the key, so these tests check which key is chosen, not the Spanish text.
const t = ((key: string) => key) as unknown as TFunction;

describe("errorText", () => {
  test("a request from another address than PUBLIC_URL explains the cause", () => {
    expect(errorText(t, { status: 403, error: "forbidden_origin" })).toBe(
      "common.wrongOrigin",
    );
  });

  test("other 403 responses keep the generic permission text", () => {
    expect(errorText(t, { status: 403, error: "forbidden" })).toBe(
      "common.forbidden",
    );
  });

  test("specific codes still win over the origin text", () => {
    expect(
      errorText(
        t,
        { status: 403, error: "forbidden_origin" },
        {
          forbidden_origin: "custom",
        },
      ),
    ).toBe("custom");
  });
});
