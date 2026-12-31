import i18next from "i18next";
import { useTranslation } from "react-i18next";
import type { sheetTabsEs } from "./sheetTabs.es";

/** Translator for the tabs of the sheet, outside the typed tree (see `tokens.ts`). */
export function useSheetTabText() {
  // Subscribes the component to language changes.
  useTranslation();
  const fixed = i18next.getFixedT(null, "sheetTabs" as never) as unknown as (
    key: string,
  ) => string;
  return (key: keyof typeof sheetTabsEs) => fixed(key);
}
