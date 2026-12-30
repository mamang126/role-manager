import { describe, expect, test } from "bun:test";
import {
  can,
  canCharacter,
  canRollHidden,
  canSeeRoll,
  characterAccess,
  type Actor,
  type InstanceAction,
  type RoomAction,
  type RoomRole,
} from "./index";

const instanceActions: InstanceAction[] = [
  "instance.users.manage",
  "instance.settings.manage",
  "room.create",
];
const roomActions: RoomAction[] = [
  "room.view",
  "room.update",
  "room.archive",
  "room.members.list",
  "room.members.remove",
  "room.gm.transfer",
  "room.invitations.manage",
  "room.board.edit",
  "room.displays.manage",
];

const user = (instanceRole: "admin" | "user", active = true): Actor => ({
  kind: "user",
  userId: "u1",
  instanceRole,
  active,
});

describe("instance actions", () => {
  // actor -> allowed actions
  const table: [string, Actor, InstanceAction[]][] = [
    ["anonymous", { kind: "anonymous" }, []],
    ["display", { kind: "display", roomId: "r1" }, []],
    ["user", user("user"), ["room.create"]],
    [
      "admin",
      user("admin"),
      ["instance.users.manage", "instance.settings.manage", "room.create"],
    ],
    ["inactive user", user("user", false), []],
    ["inactive admin", user("admin", false), []],
  ];
  for (const [name, actor, allowed] of table) {
    for (const action of instanceActions) {
      test(`${name} ${allowed.includes(action) ? "can" : "cannot"} ${action}`, () => {
        expect(can(actor, action)).toBe(allowed.includes(action));
      });
    }
  }
});

describe("room actions", () => {
  const player: RoomAction[] = ["room.view", "room.members.list"];
  const roles: [string, RoomRole | undefined, RoomAction[]][] = [
    ["outsider", undefined, []],
    ["player", "player", player],
    ["gm", "gm", roomActions],
  ];

  for (const instanceRole of ["user", "admin"] as const) {
    for (const [name, memberRole, allowed] of roles) {
      for (const action of roomActions) {
        test(`${instanceRole} as ${name}: ${action} ${allowed.includes(action) ? "allowed" : "denied"}`, () => {
          expect(
            can(user(instanceRole), action, { roomId: "r1", memberRole }),
          ).toBe(allowed.includes(action));
        });
      }
    }
  }

  test("an administrator who is not a member sees nothing of the room", () => {
    for (const action of roomActions) {
      expect(
        can(user("admin"), action, { roomId: "r1", memberRole: undefined }),
      ).toBe(false);
    }
  });

  test("a deactivated member loses every action", () => {
    for (const action of roomActions) {
      expect(
        can(user("user", false), action, { roomId: "r1", memberRole: "gm" }),
      ).toBe(false);
    }
  });

  test("anonymous is always denied", () => {
    for (const action of roomActions) {
      for (const memberRole of [undefined, "player", "gm"] as const) {
        expect(
          can({ kind: "anonymous" }, action, { roomId: "r1", memberRole }),
        ).toBe(false);
      }
    }
  });

  test("a display only views its own room", () => {
    const display: Actor = { kind: "display", roomId: "r1" };
    for (const action of roomActions) {
      expect(
        can(display, action, { roomId: "r1", memberRole: undefined }),
      ).toBe(action === "room.view");
      expect(
        can(display, action, { roomId: "r2", memberRole: undefined }),
      ).toBe(false);
    }
  });
});

describe("character permissions", () => {
  const user = (userId: string, active = true) => ({
    kind: "user" as const,
    userId,
    instanceRole: "admin" as const,
    active,
  });

  test.each([
    ["owner", "ana", undefined, "full"],
    ["game master", "gm", "gm", "full"],
    ["another player", "bea", "player", "summary"],
    ["outsider, even an administrator", "eva", undefined, "none"],
  ] as const)("%s gets %s access", (_who, userId, memberRole, access) => {
    expect(characterAccess(user(userId), { ownerId: "ana", memberRole })).toBe(
      access,
    );
  });

  test("only the owner may delete or move; the game master may edit", () => {
    const asGm = { ownerId: "ana", memberRole: "gm" as const };
    expect(canCharacter(user("gm"), "edit", asGm)).toBe(true);
    expect(canCharacter(user("gm"), "own", asGm)).toBe(false);
    expect(canCharacter(user("ana"), "own", asGm)).toBe(true);
    expect(canCharacter(user("ana", false), "edit", asGm)).toBe(false);
    expect(canCharacter({ kind: "display", roomId: "r" }, "edit", asGm)).toBe(
      false,
    );
  });
});

describe("rolls", () => {
  test("a hidden roll is only of and for the game master", () => {
    const hidden = { hidden: true };
    expect(canSeeRoll("gm", hidden)).toBe(true);
    expect(canSeeRoll("player", hidden)).toBe(false);
    expect(canSeeRoll("display", hidden)).toBe(false);
    expect(canSeeRoll("display", { hidden: false })).toBe(true);
    expect(canSeeRoll(undefined, { hidden: false })).toBe(false);
    expect(canRollHidden("gm")).toBe(true);
    expect(canRollHidden("player")).toBe(false);
  });
});
