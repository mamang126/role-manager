import { messageSchemas, type ProtocolMessage } from "./messages";

export type ParseFailureReason =
  /** The raw text is not valid JSON. */
  | "invalid_json"
  /** The JSON is an object whose `type` this protocol version does not know. */
  | "unknown_message"
  /** The `type` is known but the rest of the message does not match its schema. */
  | "invalid_message";

export type ParseResult =
  | { ok: true; message: ProtocolMessage }
  | { ok: false; reason: ParseFailureReason };

/**
 * Parses an incoming raw WebSocket text frame. Never throws.
 */
export function parseIncomingMessage(raw: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, reason: "invalid_json" };
  }

  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return { ok: false, reason: "invalid_message" };
  }

  const type = (data as { type?: unknown }).type;
  if (typeof type !== "string" || !Object.hasOwn(messageSchemas, type)) {
    return { ok: false, reason: "unknown_message" };
  }

  const schema = messageSchemas[type as keyof typeof messageSchemas];
  const result = schema.safeParse(data);
  if (!result.success) {
    return { ok: false, reason: "invalid_message" };
  }

  return { ok: true, message: result.data };
}
