import i18next from "i18next";
import { useTranslation } from "react-i18next";
import type { boardLayoutEs } from "./boardLayout.es";

type Paths<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}`;
}[keyof T & string];

/** The keys of the board layout texts (`boardLayout.es.ts`), as dotted paths. */
export type LayoutTextKey = Paths<typeof boardLayoutEs>;

export type LayoutText = (
  key: LayoutTextKey,
  options?: Record<string, string | number>,
) => string;

/** Translator for the board layout. Own namespace, so the keys are checked here (see `tokens.ts`). */
export function useLayoutText(): LayoutText {
  // Subscribes the component to language changes.
  useTranslation();
  const fixed = i18next.getFixedT(
    null,
    "boardTokens" as never,
    "layout" as never,
  ) as unknown as (key: string, options?: object) => string;
  return (key, options) => fixed(key, options);
}
