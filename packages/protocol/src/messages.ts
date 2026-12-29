import { z } from "zod";

/** Version of the WebSocket protocol. Bump it when a message changes incompatibly. */
export const PROTOCOL_VERSION = 1;

/** Client-to-server keepalive. */
export const PingMessageSchema = z.strictObject({
  type: z.literal("ping"),
});

/** Server-to-client answer to a ping. */
export const PongMessageSchema = z.strictObject({
  type: z.literal("pong"),
});

export type PingMessage = z.infer<typeof PingMessageSchema>;
export type PongMessage = z.infer<typeof PongMessageSchema>;

/** Every message the protocol knows how to read, keyed by its `type`. */
export const messageSchemas = {
  ping: PingMessageSchema,
  pong: PongMessageSchema,
} as const;

export type KnownMessageType = keyof typeof messageSchemas;
export type ProtocolMessage = PingMessage | PongMessage;
