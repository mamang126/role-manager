import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { openDatabaseHandle } from "./index";

let db: ReturnType<typeof openDatabaseHandle>;
let roomId: string;

beforeEach(async () => {
  db = openDatabaseHandle(":memory:");
  const owner = await db.auth.db
    .insert(db.auth.schema.user)
    .values({
      id: "u1",
      name: "Máster",
      email: "gm@example.com",
      emailVerified: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .returning();
  const room = await db.rooms.create({
    name: "Mesa",
    systemId: "dnd5e",
    systemVersion: "5.2.1",
    createdBy: owner[0]!.id,
  });
  roomId = room.id;
});
afterEach(() => db.settings.close());

const put = (data: unknown) =>
  db.combat.update(roomId, () => ({ data, result: undefined }));

describe("combat repository", () => {
  test("keeps one document per room, and null removes it", async () => {
    expect(await db.combat.get(roomId)).toBeUndefined();
    await put({ round: 1 });
    await put({ round: 2 });
    expect(await db.combat.get(roomId)).toEqual({ round: 2 });
    await put(null);
    expect(await db.combat.get(roomId)).toBeUndefined();
  });

  test("changes from what is stored, and a failed change writes nothing", async () => {
    await put({ round: 1 });
    const seen = await db.combat.update(roomId, (data) => ({
      data,
      result: data,
    }));
    expect(seen).toEqual({ round: 1 });
    await expect(
      db.combat.update(roomId, () => {
        throw new Error("no");
      }),
    ).rejects.toThrow("no");
    expect(await db.combat.get(roomId)).toEqual({ round: 1 });
  });

  test("goes away with its room", async () => {
    await expect(
      db.combat.update("no-room", () => ({ data: {}, result: 1 })),
    ).rejects.toThrow();
  });
});
