import i18next from "i18next";
import { useTranslation } from "react-i18next";
import type { gridToggleEs } from "./gridToggle.es";

/** Translator for the grid switch, outside the typed tree (see `tokens.ts`). */
export function useGridToggleText() {
  // Subscribes the component to language changes.
  useTranslation();
  const fixed = i18next.getFixedT(null, "gridToggle" as never) as unknown as (
    key: string,
  ) => string;
  return (key: keyof typeof gridToggleEs) => fixed(key);
}
