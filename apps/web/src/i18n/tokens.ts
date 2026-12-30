import i18next from "i18next";
import { useTranslation } from "react-i18next";
import type { boardTokensEs } from "./tokens.es";

type Paths<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}`;
}[keyof T & string];

/** The keys of the tokens panel texts (`tokens.es.ts`), as dotted paths. */
export type TokenTextKey = Paths<typeof boardTokensEs>;

export type TokenText = (
  key: TokenTextKey,
  options?: Record<string, string | number>,
) => string;

/**
 * Translator for the tokens panel. Its texts are in their own namespace, which the typed
 * resources of i18next do not list (they would make TypeScript give up elsewhere), so the
 * keys are checked here instead.
 */
export function useTokenText(): TokenText {
  // Subscribes the component to language changes.
  useTranslation();
  const fixed = i18next.getFixedT(null, "boardTokens" as never) as unknown as (
    key: string,
    options?: object,
  ) => string;
  return (key, options) => fixed(key, options);
}
