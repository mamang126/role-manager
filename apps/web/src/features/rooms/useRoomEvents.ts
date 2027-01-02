import {
  HEARTBEAT_IDLE_CLOSE_MS,
  HEARTBEAT_INTERVAL_MS,
  parseIncomingMessage,
  type RoomEvent,
} from "@role-manager/protocol";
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
    let beat: ReturnType<typeof setInterval> | undefined;

    const connect = () => {
      const protocol = location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${protocol}//${location.host}/ws`);
      socket = ws;
      let heardAt = Date.now();
      ws.onopen = () => {
        heardAt = Date.now();
        ws.send(JSON.stringify({ type: "room.subscribe", roomId }));
        // The server closes a socket that says nothing for a while (and tells the room);
        // a ping also shows us when the network went away without a close.
        beat = setInterval(() => {
          if (Date.now() - heardAt > HEARTBEAT_IDLE_CLOSE_MS) {
            // Silent for too long: give it up and come back, as after any drop.
            clearInterval(beat);
            ws.onclose = null;
            ws.close();
            timer = setTimeout(connect, delay);
            delay = Math.min(delay * 2, 8000);
            return;
          }
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, HEARTBEAT_INTERVAL_MS);
      };
      ws.onmessage = (message) => {
        heardAt = Date.now();
        if (typeof message.data !== "string") return;
        const parsed = parseIncomingMessage(message.data);
        if (!parsed.ok) return;
        const event = parsed.message;
        if (event.type === "room.subscribed") {
          delay = 500;
          handlers.current.onSynced();
        } else if (
          event.type === "character.changed" ||
          event.type === "roll.new" ||
          event.type === "combat.changed" ||
          event.type === "presence.changed"
        ) {
          handlers.current.onEvent(event);
        }
      };
      ws.onclose = (event) => {
        clearInterval(beat);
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
      clearInterval(beat);
      socket?.close();
    };
  }, [roomId]);
}
