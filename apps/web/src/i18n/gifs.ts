import i18next from "i18next";
import { useTranslation } from "react-i18next";
import type { gifsEs } from "./gifs.es";

type Paths<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}`;
}[keyof T & string];

/** Translator for the GIF texts, outside the typed tree (see `tokens.ts`). */
export function useGifText() {
  // Subscribes the component to language changes.
  useTranslation();
  const fixed = i18next.getFixedT(null, "gifs" as never) as unknown as (
    key: string,
    options?: object,
  ) => string;
  return (key: Paths<typeof gifsEs>, options?: Record<string, string>) =>
    fixed(key, options);
}
