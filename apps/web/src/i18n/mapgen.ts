import i18next from "i18next";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { mapgenEs } from "./mapgen.es";

/** Translator for the map generator, outside the typed tree (see `tokens.ts`). */
export function useMapgenText() {
  // Subscribes the component to language changes.
  const { i18n } = useTranslation();
  return useCallback(
    (key: keyof typeof mapgenEs, values?: Record<string, string>) => {
      const fixed = i18next.getFixedT(
        i18n.language,
        "mapgen" as never,
      ) as unknown as (key: string, values?: Record<string, string>) => string;
      return fixed(key, values);
    },
    [i18n.language],
  );
}
