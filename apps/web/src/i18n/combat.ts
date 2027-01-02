import i18next from "i18next";
import { useTranslation } from "react-i18next";
import type { combatEs } from "./combat.es";

type Paths<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}`;
}[keyof T & string];

/** The keys of the combat texts (`combat.es.ts`), as dotted paths. */
export type CombatTextKey = Paths<typeof combatEs>;

export type CombatText = (
  key: CombatTextKey,
  options?: Record<string, string | number>,
) => string;

/** Translator for the combat. Own namespace, so the keys are checked here (see `tokens.ts`). */
export function useCombatText(): CombatText {
  // Subscribes the component to language changes.
  useTranslation();
  const fixed = i18next.getFixedT(null, "combat" as never) as unknown as (
    key: string,
    options?: object,
  ) => string;
  return (key, options) => fixed(key, options);
}
