import { z } from "zod";
import {
  boardMessageSchemas,
  type BoardEvent,
  type BoardIntent,
} from "./board";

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

const roomId = z.string().min(1).max(100);

/** Client-to-server: watch a room. The server answers `room.subscribed` if you belong. */
export const RoomSubscribeMessageSchema = z.strictObject({
  type: z.literal("room.subscribe"),
  roomId,
});

export const RoomSubscribedMessageSchema = z.strictObject({
  type: z.literal("room.subscribed"),
  roomId,
});

/** A sheet of the room changed, appeared or left. Ask for it again over HTTP. */
export const CharacterChangedMessageSchema = z.strictObject({
  type: z.literal("character.changed"),
  roomId,
  characterId: z.string().min(1).max(100),
});

/** There is a roll you may see. Ask for the history again over HTTP. */
export const RollNewMessageSchema = z.strictObject({
  type: z.literal("roll.new"),
  roomId,
  rollId: z.string().min(1).max(100),
});

export type RoomSubscribeMessage = z.infer<typeof RoomSubscribeMessageSchema>;
export type RoomSubscribedMessage = z.infer<typeof RoomSubscribedMessageSchema>;
export type CharacterChangedMessage = z.infer<
  typeof CharacterChangedMessageSchema
>;
export type RollNewMessage = z.infer<typeof RollNewMessageSchema>;
/** Server-to-client news about a room. */
export type RoomEvent = CharacterChangedMessage | RollNewMessage;

export type PingMessage = z.infer<typeof PingMessageSchema>;
export type PongMessage = z.infer<typeof PongMessageSchema>;

/** Every message the protocol knows how to read, keyed by its `type`. */
export const messageSchemas = {
  ping: PingMessageSchema,
  pong: PongMessageSchema,
  "room.subscribe": RoomSubscribeMessageSchema,
  "room.subscribed": RoomSubscribedMessageSchema,
  "character.changed": CharacterChangedMessageSchema,
  "roll.new": RollNewMessageSchema,
  ...boardMessageSchemas,
} as const;

export type KnownMessageType = keyof typeof messageSchemas;
export type ProtocolMessage =
  | PingMessage
  | PongMessage
  | RoomSubscribeMessage
  | RoomSubscribedMessage
  | RoomEvent
  | BoardIntent
  | BoardEvent;
