import { useQuery } from "@tanstack/react-query";
import { queryClient } from "../../lib/queryClient";
import { useRoomEvents } from "../rooms/useRoomEvents";
import { combatQuery } from "./api";

/**
 * The combat of a room, as the server gives it to whoever asks, kept up to date. Sheets count
 * too: the hit points of the characters are theirs.
 */
export function useCombat(roomId: string | null | undefined) {
  const query = combatQuery(roomId ?? "");
  const result = useQuery({ ...query, enabled: Boolean(roomId) });
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: query.queryKey });
  useRoomEvents(
    roomId,
    (event) => {
      if (
        event.type === "combat.changed" ||
        event.type === "character.changed"
      ) {
        refresh();
      }
    },
    refresh,
  );
  return result.data ?? null;
}
