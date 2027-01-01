import { describe, expect, test } from "bun:test";

// The colours are hexadecimal on purpose: this reads them from the stylesheet itself.
const css = await Bun.file(new URL("./styles.css", import.meta.url)).text();

function palette(selector: string): Record<string, string> {
  const start = css.indexOf(`\n${selector} {`);
  const block = css.slice(start, css.indexOf("\n}", start));
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [
      m[1],
      m[2],
    ]),
  );
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const SURFACES = ["background", "card", "secondary", "muted"];

// WCAG 2.2 AA (NF-6): 4.5 for text, 3 for the edge of a control.
describe.each([":root", ".dark"])("contrast of %s", (selector) => {
  const colors = palette(selector);
  const ratio = (a: string, b: string) => contrast(colors[a]!, colors[b]!);

  test("text is readable on every surface", () => {
    for (const surface of SURFACES) {
      for (const text of [
        "foreground",
        "muted-foreground",
        "primary",
        "success",
        "danger",
      ]) {
        const at = `${text} on ${surface}`;
        expect([at, ratio(text, surface) >= 4.5]).toEqual([at, true]);
      }
    }
    expect(ratio("primary-foreground", "primary")).toBeGreaterThanOrEqual(4.5);
  });

  test("the edge of a field and the focus ring can be seen", () => {
    for (const surface of ["background", "card"]) {
      expect(ratio("input", surface)).toBeGreaterThanOrEqual(3);
      expect(ratio("ring", surface)).toBeGreaterThanOrEqual(3);
    }
  });
});
