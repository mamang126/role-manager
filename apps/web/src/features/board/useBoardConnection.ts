import { useEffect, useRef, useState } from "react";
import { applyBoardMessage, EMPTY_BOARD, type BoardState } from "./boardState";
import {
  createBoardConnection,
  type BoardAudience,
  type BoardConnectionStatus,
} from "./connection";

/**
 * The scene of a room as the server sends it. Every message goes through the pure reducer;
 * a gap in the numbering asks the server for the scene again. Reconnects by itself.
 */
export function useBoardConnection(
  audience: BoardAudience,
  roomId: string | undefined,
) {
  const [state, setState] = useState<BoardState>(EMPTY_BOARD);
  const [status, setStatus] = useState<BoardConnectionStatus>("connecting");
  const current = useRef(state);

  useEffect(() => {
    // The game master needs a room; without one there is nothing to watch.
    if (audience === "gm" && !roomId) return;
    current.current = EMPTY_BOARD;
    setState(EMPTY_BOARD);
    setStatus("connecting");

    const connection = createBoardConnection({
      audience,
      roomId,
      onStatus: setStatus,
      onMessage: (message) => {
        const update = applyBoardMessage(current.current, message);
        if (update.state !== current.current) {
          current.current = update.state;
          setState(update.state);
        }
        if (update.resync) connection.requestSync();
      },
    });
    const onOnline = () => connection.retryNow();
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("online", onOnline);
      connection.stop();
    };
  }, [audience, roomId]);

  return { state, status };
}
