import { parseIncomingMessage } from "@role-manager/protocol";

/** Public socket (no session): the home page only needs ping/pong. `/ws` requires login. */
export const WS_PATH = "/ws/public";

export type SocketState =
  "connecting" | "connected" | "reconnecting" | "failed";

export interface ReconnectingSocketOptions {
  url: string;
  onState: (state: SocketState) => void;
  /** Injected for tests. */
  createSocket?: (url: string) => WebSocket;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** After this many consecutive failures the socket gives up and reports `failed`. */
  maxAttempts?: number;
}

/** `ws(s)://` URL on the current origin (so the Vite proxy or the server itself answers). */
export function wsUrl(loc: Pick<Location, "protocol" | "host">): string {
  return `${loc.protocol === "https:" ? "wss:" : "ws:"}//${loc.host}${WS_PATH}`;
}

/**
 * WebSocket that sends `ping` and is `connected` only after the matching `pong`.
 * On close it retries with exponential backoff, up to `maxAttempts` times.
 */
export function createReconnectingSocket(opts: ReconnectingSocketOptions) {
  const {
    url,
    onState,
    createSocket = (u) => new WebSocket(u),
    baseDelayMs = 500,
    maxDelayMs = 8000,
    maxAttempts = 10,
  } = opts;

  let socket: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempts = 0;
  let stopped = false;
  let everConnected = false;

  function connect() {
    if (stopped) return;
    onState(everConnected || attempts > 0 ? "reconnecting" : "connecting");
    const ws = createSocket(url);
    socket = ws;
    ws.onopen = () => ws.send(JSON.stringify({ type: "ping" }));
    ws.onmessage = (event) => {
      if (typeof event.data !== "string") return;
      const parsed = parseIncomingMessage(event.data);
      if (parsed.ok && parsed.message.type === "pong") {
        attempts = 0;
        everConnected = true;
        onState("connected");
      }
    };
    ws.onclose = () => {
      if (stopped || socket !== ws) return;
      socket = null;
      attempts += 1;
      if (attempts > maxAttempts) {
        onState("failed");
        return;
      }
      onState("reconnecting");
      const delay = Math.min(baseDelayMs * 2 ** (attempts - 1), maxDelayMs);
      timer = setTimeout(connect, delay);
    };
  }

  connect();

  return {
    stop() {
      stopped = true;
      clearTimeout(timer);
      const ws = socket;
      socket = null;
      ws?.close();
    },
  };
}
