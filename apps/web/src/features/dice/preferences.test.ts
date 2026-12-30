import { DICE_COLOR_NAMES, DICE_COLORS } from "@role-manager/protocol";
import { describe, expect, test } from "bun:test";
import { DEFAULT_PREFERENCES, parsePreferences } from "./preferences";
import { textOn } from "./Stage2D";

function luminance(color: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe("dice preferences", () => {
  test.each(DICE_COLOR_NAMES)("the number reads on %s at 4.5:1", (name) => {
    const [light, dark] = [
      luminance(DICE_COLORS[name]),
      luminance(textOn(DICE_COLORS[name])),
    ].sort((a, b) => b - a) as [number, number];
    expect((light + 0.05) / (dark + 0.05)).toBeGreaterThanOrEqual(4.5);
  });

  test("what is stored is read back", () => {
    const chosen = {
      color: "red",
      sound: false,
      vibration: false,
      animation: false,
      threeD: false,
    } as const;
    expect(parsePreferences(JSON.stringify(chosen))).toEqual(chosen);
  });

  test.each([null, "", "nonsense", "7", "null", '{"color":"toString"}'])(
    "%p falls back to the defaults",
    (raw) => {
      expect(parsePreferences(raw)).toEqual(DEFAULT_PREFERENCES);
    },
  );
});
