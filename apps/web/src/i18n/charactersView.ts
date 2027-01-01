import i18next from "i18next";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { charactersViewEs } from "./charactersView.es";

export type ViewTextKey = keyof typeof charactersViewEs;

export type ViewText = (
  key: ViewTextKey,
  values?: Record<string, string | number>,
) => string;

/** Translator for the assistant and list texts, outside the typed tree (see `sheetView.ts`). */
export function useViewText(): ViewText {
  const { i18n } = useTranslation();
  return useCallback(
    (key, values) => {
      const fixed = i18next.getFixedT(
        i18n.language,
        "charactersView" as never,
      ) as unknown as (key: string, values?: object) => string;
      return fixed(key, values);
    },
    [i18n.language],
  );
}
