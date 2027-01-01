import i18next from "i18next";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { roomEs } from "./room.es";

type Base<K extends string> = K extends `${infer B}_${"one" | "other"}` ? B : K;

/** Keys of the room texts; plural forms (`_one`, `_other`) are asked for by their base. */
export type RoomTextKey = Base<keyof typeof roomEs & string>;

export type RoomText = (
  key: RoomTextKey,
  values?: Record<string, string | number>,
) => string;

/** Translator for the room page, outside the typed tree (see `tokens.ts`). */
export function useRoomText(): RoomText {
  const { i18n } = useTranslation();
  return useCallback(
    (key, values) => {
      const fixed = i18next.getFixedT(
        i18n.language,
        "room" as never,
      ) as unknown as (key: string, values?: object) => string;
      return fixed(key, values);
    },
    [i18n.language],
  );
}
