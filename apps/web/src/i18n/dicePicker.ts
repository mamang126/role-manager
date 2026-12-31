import i18next from "i18next";
import { useTranslation } from "react-i18next";
import type { dicePickerEs } from "./dicePicker.es";

/** Translator for the dice picker, outside the typed tree (see `tokens.ts`). */
export function useDicePickerText() {
  // Subscribes the component to language changes.
  useTranslation();
  const fixed = i18next.getFixedT(null, "dicePicker" as never) as unknown as (
    key: string,
    options?: object,
  ) => string;
  return (
    key: keyof typeof dicePickerEs,
    options?: Record<string, string | number>,
  ) => fixed(key, options);
}
