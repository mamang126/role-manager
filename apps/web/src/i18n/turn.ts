import i18next from "i18next";
import { useTranslation } from "react-i18next";
import type { turnEs } from "./turn.es";

type Paths<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}`;
}[keyof T & string];

/** The keys of the turn help texts (`turn.es.ts`), as dotted paths. */
export type TurnTextKey = Paths<typeof turnEs>;

export type TurnText = (
  key: TurnTextKey,
  options?: Record<string, string | number>,
) => string;

/** Translator for the turn help. Own namespace, so the keys are checked here (see `tokens.ts`). */
export function useTurnText(): TurnText {
  // Subscribes the component to language changes.
  useTranslation();
  const fixed = i18next.getFixedT(null, "turn" as never) as unknown as (
    key: string,
    options?: object,
  ) => string;
  return (key, options) => fixed(key, options);
}
