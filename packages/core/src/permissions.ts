/** A person's role inside one room. */
export type RoomRole = "gm" | "player";

/** Instance-wide role. Being an administrator gives no access to room content (D-28). */
export type InstanceRole = "admin" | "user";

/** Who is asking. */
export type Actor =
  | { kind: "anonymous" }
  | {
      kind: "user";
      userId: string;
      instanceRole: InstanceRole;
      /** A deactivated user can do nothing. */
      active: boolean;
    }
  | { kind: "display"; roomId: string };

/** Actions on the instance as a whole. */
export type InstanceAction =
  "instance.users.manage" | "instance.settings.manage" | "room.create";

/** Actions on one room. */
export type RoomAction =
  | "room.view"
  | "room.update"
  | "room.archive"
  | "room.members.list"
  | "room.members.remove"
  | "room.gm.transfer"
  | "room.invitations.manage"
  /** Change the board: scenes, tokens, drawings, what is shown. Only the game master (F4-4). */
  | "room.board.edit"
  /** Pair, list and revoke the screens of the room (F4-11). Only the game master. */
  | "room.displays.manage";

export type Action = InstanceAction | RoomAction;

export interface RoomResource {
  roomId: string;
  /** The actor's role in this room, or `undefined` if they do not belong to it. */
  memberRole: RoomRole | undefined;
}

const playerActions: ReadonlySet<RoomAction> = new Set([
  "room.view",
  "room.members.list",
]);

const gmActions: ReadonlySet<RoomAction> = new Set([
  ...playerActions,
  "room.update",
  "room.archive",
  "room.members.remove",
  "room.gm.transfer",
  "room.invitations.manage",
  "room.board.edit",
  "room.displays.manage",
]);

const displayActions: ReadonlySet<RoomAction> = new Set(["room.view"]);

/**
 * Decides whether `actor` may do `action`. Pure and deny-by-default: anything not listed is
 * refused. The server calls it before every operation; the browser never decides.
 *
 * - Instance actions take no resource.
 * - Room actions need the room and the actor's role in it, which the caller reads from the database.
 */
export function can(actor: Actor, action: InstanceAction): boolean;
export function can(
  actor: Actor,
  action: RoomAction,
  resource: RoomResource,
): boolean;
export function can(
  actor: Actor,
  action: Action,
  resource?: RoomResource,
): boolean {
  switch (actor.kind) {
    case "anonymous":
      return false;
    case "display":
      return (
        resource !== undefined &&
        resource.roomId === actor.roomId &&
        displayActions.has(action as RoomAction)
      );
    case "user": {
      if (!actor.active) return false;
      switch (action) {
        case "instance.users.manage":
        case "instance.settings.manage":
          return actor.instanceRole === "admin";
        case "room.create":
          return true;
        default: {
          if (resource === undefined) return false;
          if (resource.memberRole === "gm") return gmActions.has(action);
          if (resource.memberRole === "player")
            return playerActions.has(action);
          return false;
        }
      }
    }
    default:
      return false;
  }
}

/** What someone can do with a character sheet. */
export interface CharacterResource {
  ownerId: string;
  /** The actor's role in the room the character is in, if it is in one and they belong. */
  memberRole: RoomRole | undefined;
}

/**
 * `full` for the owner and for the game master of its room; `summary` (name, class,
 * portrait and rough health, PE-10) for the other members of that room; `none` for anyone
 * else, administrators included (D-28).
 */
export function characterAccess(
  actor: Actor,
  character: CharacterResource,
): "full" | "summary" | "none" {
  if (actor.kind !== "user" || !actor.active) return "none";
  if (actor.userId === character.ownerId) return "full";
  if (character.memberRole === "gm") return "full";
  if (character.memberRole === "player") return "summary";
  return "none";
}

/**
 * Editing and playing: owner or game master of its room (D-56). Deleting, duplicating and
 * moving between rooms: only the owner.
 */
export function canCharacter(
  actor: Actor,
  action: "edit" | "own",
  character: CharacterResource,
): boolean {
  if (characterAccess(actor, character) !== "full") return false;
  return (
    action === "edit" ||
    (actor.kind === "user" && actor.userId === character.ownerId)
  );
}

/**
 * Undoing a change to a sheet (D-65): anyone who may edit it undoes their own changes; only the
 * game master of its room undoes anybody's.
 */
export function canUndoAnyChange(
  actor: Actor,
  character: CharacterResource,
): boolean {
  return (
    canCharacter(actor, "edit", character) && character.memberRole === "gm"
  );
}

/**
 * Hidden rolls are of the game master and only for the game master (arquitectura.md,
 * «Tiradas ocultas»): players and the display get nothing, not even that there was one.
 */
export function canSeeRoll(
  memberRole: RoomRole | "display" | undefined,
  roll: { hidden: boolean },
): boolean {
  if (!memberRole) return false;
  return !roll.hidden || memberRole === "gm";
}

/** Only the game master throws hidden dice, and only they reveal them. */
export function canRollHidden(memberRole: RoomRole | undefined): boolean {
  return memberRole === "gm";
}
