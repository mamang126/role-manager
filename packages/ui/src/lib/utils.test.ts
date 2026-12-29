import { expect, test } from "bun:test";
import { cn } from "./utils";

test("cn merges conflicting Tailwind classes and drops falsy values", () => {
  expect(cn("px-2", false && "hidden", "px-4")).toBe("px-4");
});
