import { z } from "zod";
import {
  boardMessageSchemas,
  type BoardEvent,
  type BoardIntent,
} from "./board";

/** Version of the WebSocket protocol. Bump it when a message changes incompatibly. */
export const PROTOCOL_VERSION = 1;

/**
 * Largest text frame a client may send to the game socket, in UTF-8 bytes. It fits the
 * largest valid `drawing.add` (5000 points with the longest numbers JSON can write).
 * Above it the server closes the connection with `CLOSE_CODES.messageTooBig`.
 */
export const MAX_MESSAGE_BYTES = 256 * 1024;
/**
 * Messages a connection may send in one second, valid or not. The rest of that second is
 * dropped unread; `token.drag` at its own limit leaves room for other messages.
 */
export const MAX_MESSAGES_PER_SECOND = 30;
/** Dropped messages in one second after which the server closes with `tooManyMessages`. */
export const MAX_DROPPED_PER_SECOND = 30;
/** Most `token.drag` relayed per token and sender in one second; those in between are dropped. */
export const MAX_DRAGS_PER_SECOND = 20;

/** Why the server closed a game or display socket. */
export const CLOSE_CODES = {
  /** A frame larger than `MAX_MESSAGE_BYTES`. Standard code. */
  messageTooBig: 1009,
  /** The session was closed, expired or revoked: sign in again. */
  sessionEnded: 4401,
  /** No longer allowed: removed from the room, account deactivated, display revoked, role changed. */
  forbidden: 4403,
  /** Kept sending above `MAX_MESSAGES_PER_SECOND`. */
  tooManyMessages: 4429,
} as const;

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
