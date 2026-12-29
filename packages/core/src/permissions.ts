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
  | "room.invitations.manage";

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
