import { useSyncExternalStore } from "react";

/** Whether a media query matches now, kept up to date. */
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

/** From a tablet held flat up: the panels sit beside the map; below it they are sheets. */
export const WIDE_QUERY = "(min-width: 1024px)";
