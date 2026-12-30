import i18next from "i18next";
import { useTranslation } from "react-i18next";
import type { displaysEs } from "./displays.es";

type Paths<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}`;
}[keyof T & string];

/** The keys of the pairing texts (`displays.es.ts`), as dotted paths. */
export type DisplayTextKey = Paths<typeof displaysEs>;

export type DisplayText = (
  key: DisplayTextKey,
  options?: Record<string, string | number>,
) => string;

/**
 * Translator for the pairing pages (F4-11). Its texts are in their own namespace, which the typed
 * resources of i18next do not list (they would make TypeScript give up elsewhere), so the
 * keys are checked here instead.
 */
export function useDisplayText(): DisplayText {
  // Subscribes the component to language changes.
  useTranslation();
  const fixed = i18next.getFixedT(null, "displays" as never) as unknown as (
    key: string,
    options?: object,
  ) => string;
  return (key, options) => fixed(key, options);
}
