import i18next from "i18next";
import { useTranslation } from "react-i18next";
import type { presenceEs } from "./presence.es";

type Paths<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}`;
}[keyof T & string];

/** The keys of the presence texts (`presence.es.ts`), as dotted paths. */
export type PresenceTextKey = Paths<typeof presenceEs>;

export type PresenceText = (
  key: PresenceTextKey,
  options?: Record<string, string | number>,
) => string;

/**
 * Translator for the presence block. Its texts are in their own namespace, which the typed
 * resources of i18next do not list (they would make TypeScript give up elsewhere), so the
 * keys are checked here instead.
 */
export function usePresenceText(): PresenceText {
  // Subscribes the component to language changes.
  useTranslation();
  const fixed = i18next.getFixedT(null, "presence" as never) as unknown as (
    key: string,
    options?: object,
  ) => string;
  return (key, options) => fixed(key, options);
}
