import { describe, expect, test } from "bun:test";
import type { PresenceChangedMessage } from "@role-manager/protocol";
import { presenceRows } from "./presence";

const message: PresenceChangedMessage = {
  type: "presence.changed",
  roomId: "r1",
  people: [
    { userId: "u3", name: "Óscar", role: "player" },
    { userId: "u2", name: "Ana", role: "player" },
    { userId: "u1", name: "Zoe", role: "gm" },
    { userId: "u4", name: "beatriz", role: "player" },
  ],
  displays: [
    { displayId: "d2", label: "Tablet", connected: false },
    { displayId: "d1", label: "Tele del salón", connected: true },
  ],
};

describe("presence rows", () => {
  test("the game master goes first, then people by name ignoring case and accents, and I am marked", () => {
    const { people } = presenceRows(message, "u2", true);
    expect(people.map((p) => p.name)).toEqual([
      "Zoe",
      "Ana",
      "beatriz",
      "Óscar",
    ]);
    expect(people.map((p) => p.role)).toEqual([
      "gm",
      "player",
      "player",
      "player",
    ]);
    expect(people.filter((p) => p.isMe).map((p) => p.key)).toEqual(["u2"]);
  });

  test("the game master sees the screens, sorted by label, with their state", () => {
    const { displays } = presenceRows(message, "u1", true);
    expect(displays).toEqual([
      { key: "d2", label: "Tablet", connected: false },
      { key: "d1", label: "Tele del salón", connected: true },
    ]);
  });

  test("a player sees no screens, even if the message held them", () => {
    expect(presenceRows(message, "u2", false).displays).toEqual([]);
    const { displays: _omitted, ...withoutScreens } = message;
    expect(presenceRows(withoutScreens, "u1", true).displays).toEqual([]);
  });
});
