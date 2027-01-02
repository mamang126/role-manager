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
/** Every socket (game and display) sends a `ping` this often, so a silent drop shows up (F4-13). */
export const HEARTBEAT_INTERVAL_MS = 15_000;
/**
 * The server closes a game or display socket that sends nothing at all for this long. 90 s, not
 * 40 s: Chrome runs timers in hidden tabs about once a minute, so a backgrounded tab's ping
 * can arrive 60 s apart and must not be taken for a dead network.
 */
export const HEARTBEAT_IDLE_CLOSE_MS = 90_000;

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
  /** Sent nothing, not even a `ping`, for `HEARTBEAT_IDLE_CLOSE_MS`: the network was lost. Reconnect. */
  idle: 4408,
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

/** The combat changed in something you may see. Ask for it again over HTTP. */
export const CombatChangedMessageSchema = z.strictObject({
  type: z.literal("combat.changed"),
  roomId,
});

/** Most people and screens a presence message lists. */
export const MAX_PRESENCE_ENTRIES = 200;

/**
 * Who is connected to the room now (F4-13). The whole state each time, not a change. Only
 * visible names and roles: no email, session or device. `displays` (paired screens, with
 * their label and whether they are connected) is only sent to the game master.
 */
export const PresenceChangedMessageSchema = z.strictObject({
  type: z.literal("presence.changed"),
  roomId,
  people: z
    .array(
      z.strictObject({
        userId: z.string().min(1).max(100),
        name: z.string().max(200),
        role: z.enum(["gm", "player"]),
      }),
    )
    .max(MAX_PRESENCE_ENTRIES),
  displays: z
    .array(
      z.strictObject({
        displayId: z.string().min(1).max(100),
        label: z.string().max(200),
        connected: z.boolean(),
      }),
    )
    .max(MAX_PRESENCE_ENTRIES)
    .optional(),
});

export type RoomSubscribeMessage = z.infer<typeof RoomSubscribeMessageSchema>;
export type RoomSubscribedMessage = z.infer<typeof RoomSubscribedMessageSchema>;
export type CharacterChangedMessage = z.infer<
  typeof CharacterChangedMessageSchema
>;
export type RollNewMessage = z.infer<typeof RollNewMessageSchema>;
export type CombatChangedMessage = z.infer<typeof CombatChangedMessageSchema>;
export type PresenceChangedMessage = z.infer<
  typeof PresenceChangedMessageSchema
>;
/** Server-to-client news about a room. */
export type RoomEvent =
  | CharacterChangedMessage
  | RollNewMessage
  | CombatChangedMessage
  | PresenceChangedMessage;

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
  "combat.changed": CombatChangedMessageSchema,
  "presence.changed": PresenceChangedMessageSchema,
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
