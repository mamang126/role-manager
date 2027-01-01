import { useSyncExternalStore } from "react";

/** Whether a CSS media query matches now, and again whenever it changes. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", notify);
      return () => list.removeEventListener("change", notify);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** From a tablet held flat up: the board panels sit beside the map; below it they are sheets. */
export const WIDE_QUERY = "(min-width: 1024px)";
