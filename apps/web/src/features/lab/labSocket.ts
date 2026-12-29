import {
  parseLabServerMessage,
  type LabClockRequest,
  type LabMove,
  type LabServerMessage,
} from "./messages";

export type LabSocketState = "connecting" | "open" | "closed";

/** `ws(s)://` URL of `/ws/lab` on the page's own origin (the Vite proxy or the server answers). */
export function labWsUrl(loc: Pick<Location, "protocol" | "host">): string {
  return `${loc.protocol === "https:" ? "wss:" : "ws:"}//${loc.host}/ws/lab`;
}

export interface LabSocketOptions {
  url: string;
  onState: (state: LabSocketState) => void;
  /** `receivedAt` is the device clock when the frame arrived; used for the clock estimate. */
  onMessage?: (message: LabServerMessage, receivedAt: number) => void;
  retryMs?: number;
}

/** Lab WebSocket: reconnects after a close (tablets sleep). Stop it in effect cleanup. */
export function createLabSocket(opts: LabSocketOptions) {
  const { url, onState, onMessage, retryMs = 1000 } = opts;
  let ws: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  function connect() {
    if (stopped) return;
    onState("connecting");
    const socket = new WebSocket(url);
    ws = socket;
    socket.onopen = () => onState("open");
    socket.onmessage = (event) => {
      const msg = parseLabServerMessage(event.data);
      if (msg) onMessage?.(msg, Date.now());
    };
    socket.onclose = () => {
      if (ws === socket) ws = null;
      if (stopped) return;
      onState("closed");
      timer = setTimeout(connect, retryMs);
    };
  }

  connect();

  return {
    send(message: LabMove | LabClockRequest) {
      // WebSocket.OPEN is 1; a closed socket just drops the message (the lab does not queue).
      if (ws?.readyState === 1) ws.send(JSON.stringify(message));
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      ws?.close();
      ws = null;
    },
  };
}
