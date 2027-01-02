import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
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

/**
 * The game master's combat for their board. It opens no connection of its own: the board
 * already hears the room and says when to ask again.
 */
export function useBoardCombat(roomId: string | undefined) {
  const result = useQuery({
    ...combatQuery(roomId ?? ""),
    enabled: Boolean(roomId),
  });
  const refresh = useCallback(() => {
    if (!roomId) return;
    void queryClient.invalidateQueries({
      queryKey: combatQuery(roomId).queryKey,
    });
  }, [roomId]);
  const combat = result.data?.audience === "gm" ? result.data : null;
  return { combat, refresh };
}
