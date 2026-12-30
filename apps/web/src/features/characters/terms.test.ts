import { describe, expect, test } from "bun:test";
import { loadCatalog } from "../../../../../packages/system-dnd5e/src/content";
import { parseBlocks } from "../manual/blocks";
import { FIELD_TERMS, SHEET_TERMS } from "./terms";

const catalog = loadCatalog();

describe("labels of the character screens", () => {
  // A broken link here would be a term a novice taps and finds nothing.
  test.each(Object.entries({ ...FIELD_TERMS, ...SHEET_TERMS }))(
    "%s is explained",
    (_label, ref) => {
      const [path = "", passage] = ref.split("#");
      const [type = "", id = ""] = path.split("/");
      const entry = catalog.get(type, id);
      expect(entry).toBeDefined();
      if (!passage) return;
      const text = entry && "text" in entry ? (entry.text?.es ?? "") : "";
      const starts = parseBlocks(text).some(
        (b) =>
          (b.kind === "paragraph" || b.kind === "heading") &&
          b.text.startsWith(passage),
      );
      expect(starts).toBe(true);
    },
  );
});
