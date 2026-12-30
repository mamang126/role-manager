import { parseIncomingMessage, type RoomEvent } from "@role-manager/protocol";
import { useEffect, useRef } from "react";

/**
 * Watches a room over the game socket. `onEvent` gets the news; `onSynced` runs each time
 * the subscription starts, to ask again for whatever may have changed while offline.
 */
export function useRoomEvents(
  roomId: string | null | undefined,
  onEvent: (event: RoomEvent) => void,
  onSynced: () => void,
) {
  const handlers = useRef({ onEvent, onSynced });
  handlers.current = { onEvent, onSynced };

  useEffect(() => {
    if (!roomId) return;
    let socket: WebSocket | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = 500;
    let stopped = false;

    const connect = () => {
      const protocol = location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${protocol}//${location.host}/ws`);
      socket = ws;
      ws.onopen = () =>
        ws.send(JSON.stringify({ type: "room.subscribe", roomId }));
      ws.onmessage = (message) => {
        if (typeof message.data !== "string") return;
        const parsed = parseIncomingMessage(message.data);
        if (!parsed.ok) return;
        const event = parsed.message;
        if (event.type === "room.subscribed") {
          delay = 500;
          handlers.current.onSynced();
        } else if (
          event.type === "character.changed" ||
          event.type === "roll.new"
        ) {
          handlers.current.onEvent(event);
        }
      };
      ws.onclose = (event) => {
        // 4403: the account may no longer connect.
        if (stopped || event.code === 4403) return;
        timer = setTimeout(connect, delay);
        delay = Math.min(delay * 2, 8000);
      };
    };
    connect();

    return () => {
      stopped = true;
      clearTimeout(timer);
      socket?.close();
    };
  }, [roomId]);
}
