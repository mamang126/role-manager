import { describe, expect, test } from "bun:test";
import type { RoomRole, RoomsRepository } from "@role-manager/db";
import { createRoomHub } from "./room-hub";

const roles: Record<string, RoomRole> = { gm: "gm", ana: "player" };
const rooms = {
  getMemberRole: async (_room: string, userId: string) => roles[userId],
} as unknown as RoomsRepository;

function socket() {
  const received: string[] = [];
  return { received, send: (data: string) => received.push(data) };
}
const event = {
  type: "character.changed",
  roomId: "r1",
  characterId: "c1",
} as const;

describe("room hub", () => {
  test("sends to the members watching that room, within the audience", async () => {
    const hub = createRoomHub(rooms);
    const gm = socket();
    const ana = socket();
    const elsewhere = socket();
    const expelled = socket();
    hub.subscribe(gm, "gm", "r1");
    hub.subscribe(ana, "ana", "r1");
    hub.subscribe(elsewhere, "gm", "r2");
    hub.subscribe(expelled, "bea", "r1");
    await hub.publish(event, (_userId, role) => role === "gm");
    expect(gm.received).toHaveLength(1);
    expect(ana.received).toHaveLength(0);
    await hub.publish(event);
    expect(ana.received).toEqual([JSON.stringify(event)]);
    expect(elsewhere.received).toHaveLength(0);
    expect(expelled.received).toHaveLength(0);
  });

  test("forgets a closed socket", async () => {
    const hub = createRoomHub(rooms);
    const ana = socket();
    hub.subscribe(ana, "ana", "r1");
    hub.unsubscribe(ana);
    await hub.publish(event);
    expect(ana.received).toHaveLength(0);
  });
});
