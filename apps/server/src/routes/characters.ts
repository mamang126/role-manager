import {
  canCharacter,
  canUndoAnyChange,
  characterAccess,
  rollAbilityScore,
  secureRoller,
} from "@role-manager/core";
import type {
  CharacterRecord,
  CharactersRepository,
  RoomRole,
  RoomsRepository,
  UsersRepository,
} from "@role-manager/db";
import {
  applyPlay,
  applyRecommendations,
  assistantView,
  buildPregenerated,
  characterModel,
  characterSchema,
  choicesSchema,
  deriveSheet,
  turnHelp,
  emptyCharacter,
  playActionSchema,
  PORTRAITS,
  PREGENERATED,
  SCHEMA_VERSION,
  startingInventory,
  stateSchema,
  validateCharacter,
  type CharacterData,
} from "@role-manager/system-dnd5e";
import type { Catalog } from "@role-manager/system-dnd5e/content";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { z } from "zod";
import type { Auth } from "../auth";
import { requireUser, userActor, type Env } from "../http";
import type { RoomHub } from "../room-hub";
import { roomAccess, type RoomEnv } from "./room-access";

export interface CharacterDeps {
  auth: Auth;
  users: UsersRepository;
  rooms: RoomsRepository;
  characters: CharactersRepository;
  catalog: Catalog;
  hub: RoomHub;
  /** A finished sheet of the room changed, appeared or left. */
  onSheetChanged?: (roomId: string, characterId: string) => Promise<void>;
}

interface CharacterEnv extends Env {
  Variables: Env["Variables"] & {
    record: CharacterRecord;
    data: CharacterData;
    memberRole: RoomRole | undefined;
  };
}

const revision = z.number().int().positive();
const roomId = z.string().min(1).max(100);
const createSchema = z.strictObject({ roomId: roomId.nullable().optional() });
const updateSchema = z.strictObject({
  revision,
  name: z.string().trim().max(60).optional(),
  portrait: z.enum(PORTRAITS).optional(),
  notes: z.string().max(2000).optional(),
  step: z.string().max(30).optional(),
  choices: choicesSchema.optional(),
});
const revisionSchema = z.strictObject({ revision });
const moveSchema = z.strictObject({ revision, roomId: roomId.nullable() });
const playSchema = z.strictObject({ revision, action: playActionSchema });

const notFound = { error: "not_found" } as const;
const forbidden = { error: "forbidden" } as const;
const invalid = { error: "invalid_request" } as const;
const conflict = { error: "conflict" } as const;

export const readCharacter = (record: CharacterRecord): CharacterData =>
  characterModel.read(record.data, record.schemaVersion);

/** Rough health that the rest of the table may see (PE-10, D-59). */
export function health(
  data: CharacterData,
  catalog: Catalog,
): "healthy" | "hurt" | "down" {
  const damage = data.state?.damage ?? 0;
  if (damage === 0) return "healthy";
  const max = deriveSheet(data, catalog).hitPoints.total;
  return damage >= max ? "down" : "hurt";
}

/** The only fields another player receives. Built from scratch, never by deleting. */
export function summary(
  record: CharacterRecord,
  data: CharacterData,
  catalog: Catalog,
) {
  return {
    access: "summary" as const,
    id: record.id,
    name: data.name,
    className: catalog.get("class", data.choices.classId ?? "")?.name.es ?? "",
    portrait: data.portrait,
    health: health(data, catalog),
  };
}

/** A line of a list of sheets the caller may see entirely. */
function listItem(
  record: CharacterRecord,
  data: CharacterData,
  catalog: Catalog,
) {
  const name = (type: string, id: string | undefined) =>
    catalog.get(type, id ?? "")?.name.es ?? "";
  const ready = record.status === "ready";
  const max = ready ? deriveSheet(data, catalog).hitPoints.total : 0;
  return {
    access: "full" as const,
    id: record.id,
    revision: record.revision,
    status: record.status,
    roomId: record.roomId,
    name: data.name,
    className: name("class", data.choices.classId),
    speciesName: name("species", data.choices.speciesId),
    portrait: data.portrait,
    ...(ready
      ? {
          health: health(data, catalog),
          hitPoints: {
            current: Math.max(0, max - (data.state?.damage ?? 0)),
            max,
          },
        }
      : {}),
  };
}

/** Everything the owner and the game master get. */
export function present(
  record: CharacterRecord,
  data: CharacterData,
  catalog: Catalog,
  userId: string,
) {
  return {
    access: "full" as const,
    id: record.id,
    revision: record.revision,
    status: record.status,
    roomId: record.roomId,
    isOwner: record.ownerId === userId,
    data,
    sheet: deriveSheet(data, catalog),
    issues: record.status === "draft" ? validateCharacter(data, catalog) : [],
  };
}

export async function parseBody<S extends z.ZodType>(
  c: Context,
  schema: S,
): Promise<z.output<S> | undefined> {
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  return parsed.success ? parsed.data : undefined;
}

export function characterRoutes(deps: CharacterDeps) {
  const app = new Hono<CharacterEnv>();
  const { characters, rooms, catalog, hub } = deps;

  /** Tells the room. A draft is news only for its owner and the game master. */
  const announce = (
    record: Pick<CharacterRecord, "id" | "ownerId" | "status">,
    ...roomIds: (string | null)[]
  ) =>
    Promise.all(
      [...new Set(roomIds)].map(async (id) => {
        if (!id) return;
        await hub.publish(
          { type: "character.changed", roomId: id, characterId: record.id },
          (userId, role) =>
            record.status === "ready" ||
            userId === record.ownerId ||
            role === "gm",
        );
        if (record.status === "ready") {
          await deps.onSheetChanged?.(id, record.id);
        }
      }),
    );

  /** The full view, saying whether there is a game change to undo (D-65: theirs, or any if GM). */
  const view = async (
    record: CharacterRecord,
    user: CharacterEnv["Variables"]["user"],
  ) => {
    const [last] = await characters.listChanges(record.id);
    const memberRole = record.roomId
      ? await rooms.getMemberRole(record.roomId, user.id)
      : undefined;
    const mayUndoAny = canUndoAnyChange(userActor(user), {
      ownerId: record.ownerId,
      memberRole,
    });
    return {
      ...present(record, readCharacter(record), catalog, user.id),
      canUndo: last?.kind === "play" && (last.userId === user.id || mayUndoAny),
    };
  };

  app.use("*", requireUser(deps.auth, deps.users));

  /** Loads `:id`; whoever has nothing to do with it gets 404, as if it did not exist. */
  const load: MiddlewareHandler<CharacterEnv> = async (c, next) => {
    const record = await characters.get(c.req.param("id") ?? "");
    if (!record) return c.json(notFound, 404);
    const memberRole = record.roomId
      ? await rooms.getMemberRole(record.roomId, c.get("user").id)
      : undefined;
    const access = characterAccess(userActor(c.get("user")), {
      ownerId: record.ownerId,
      memberRole,
    });
    // A draft is nobody else's business yet.
    if (
      access === "none" ||
      (access === "summary" && record.status === "draft")
    ) {
      return c.json(notFound, 404);
    }
    c.set("record", record);
    c.set("memberRole", memberRole);
    c.set("data", readCharacter(record));
    await next();
  };

  const may = (c: Context<CharacterEnv>, action: "edit" | "own") =>
    canCharacter(userActor(c.get("user")), action, {
      ownerId: c.get("record").ownerId,
      memberRole: c.get("memberRole"),
    });

  /** Saves new data with the revision the client read; 409 if someone else wrote first. */
  const save = async (
    c: Context<CharacterEnv>,
    expected: number,
    data: CharacterData,
    kind: string,
    changes: { status?: "ready"; roomId?: string | null } = {},
  ) => {
    // The data was computed from what `load` read: an older copy must not be written back.
    if (expected !== c.get("record").revision) return c.json(conflict, 409);
    // Nothing is stored that could not be read again.
    if (!characterSchema.safeParse(data).success) return c.json(invalid, 422);
    const result = await characters.update(
      c.get("record").id,
      expected,
      { data, schemaVersion: SCHEMA_VERSION, ...changes },
      { userId: c.get("user").id, kind },
    );
    if (!result.ok) {
      return result.reason === "not_found"
        ? c.json(notFound, 404)
        : c.json(conflict, 409);
    }
    await announce(
      result.character,
      c.get("record").roomId,
      result.character.roomId,
    );
    return c.json(await view(result.character, c.get("user")), 200);
  };

  /** True if the user may put a character in that room (they belong to it). */
  const canJoin = async (userId: string, id: string) => {
    const room = await rooms.get(id);
    return (
      room?.systemId === characterModel.systemId &&
      room.archivedAt === null &&
      (await rooms.getMemberRole(id, userId)) !== undefined
    );
  };

  app.get("/", async (c) => {
    const list = await characters.listByOwner(c.get("user").id);
    return c.json(list.map((r) => listItem(r, readCharacter(r), catalog)));
  });

  // Ready-made characters, one per class (PE-7). Choosing one copies it.
  app.get("/pregenerated", (c) =>
    c.json(
      PREGENERATED.map((p) => ({
        classId: p.classId,
        name: p.name,
        portrait: p.portrait,
        className: catalog.get("class", p.classId)?.name.es ?? p.classId,
        speciesName: catalog.get("species", p.speciesId)?.name.es ?? "",
      })),
    ),
  );

  app.post("/pregenerated/:classId", async (c) => {
    const body = await parseBody(c, createSchema);
    if (!body) return c.json(invalid, 400);
    const data = buildPregenerated(c.req.param("classId"), catalog);
    if (!data) return c.json(notFound, 404);
    const userId = c.get("user").id;
    if (body.roomId && !(await canJoin(userId, body.roomId))) {
      return c.json(notFound, 404);
    }
    const record = await characters.create({
      ownerId: userId,
      systemId: characterModel.systemId,
      schemaVersion: SCHEMA_VERSION,
      status: "ready",
      data,
      roomId: body.roomId ?? null,
    });
    await announce(record, record.roomId);
    return c.json({ id: record.id }, 201);
  });

  app.post("/", async (c) => {
    const body = await parseBody(c, createSchema);
    if (!body) return c.json(invalid, 400);
    const userId = c.get("user").id;
    if (body.roomId && !(await canJoin(userId, body.roomId))) {
      return c.json(notFound, 404);
    }
    const record = await characters.create({
      ownerId: userId,
      systemId: characterModel.systemId,
      schemaVersion: SCHEMA_VERSION,
      data: emptyCharacter(),
      roomId: body.roomId ?? null,
    });
    await announce(record, record.roomId);
    return c.json({ id: record.id }, 201);
  });

  app.get("/:id", load, async (c) => {
    const record = c.get("record");
    const access = characterAccess(userActor(c.get("user")), {
      ownerId: record.ownerId,
      memberRole: c.get("memberRole"),
    });
    return access === "full"
      ? c.json(await view(record, c.get("user")))
      : c.json(summary(record, c.get("data"), catalog));
  });

  app.put("/:id", load, async (c) => {
    if (!may(c, "edit")) return c.json(forbidden, 403);
    const body = await parseBody(c, updateSchema);
    if (!body) return c.json(invalid, 400);
    const { revision: expected, choices, ...fields } = body;
    const data = c.get("data");
    const next: CharacterData = { ...data };
    if (fields.name !== undefined) next.name = fields.name;
    if (fields.portrait !== undefined) next.portrait = fields.portrait;
    if (fields.notes !== undefined) next.notes = fields.notes;
    if (fields.step !== undefined) next.step = fields.step;
    if (choices) {
      // The choices of a finished character are fixed: duplicate it to change them.
      if (c.get("record").status !== "draft") return c.json(conflict, 409);
      // Dice results belong to the server, whatever the client sends.
      const rolled = data.choices.abilities.rolled;
      const abilities = { ...choices.abilities, rolled };
      if (!rolled) delete abilities.rolled;
      next.choices = { ...choices, abilities };
    }
    return save(c, expected, next, "edit");
  });

  // 4d6 without the lowest, six times (rule «crear-tu-personaje»). Once per character.
  app.post("/:id/roll-abilities", load, async (c) => {
    if (!may(c, "edit")) return c.json(forbidden, 403);
    const body = await parseBody(c, revisionSchema);
    if (!body) return c.json(invalid, 400);
    const data = c.get("data");
    if (
      c.get("record").status !== "draft" ||
      data.choices.abilities.rolled !== undefined
    ) {
      return c.json(conflict, 409);
    }
    const rolled = Array.from({ length: 6 }, () => rollAbilityScore().total);
    const next: CharacterData = {
      ...data,
      choices: {
        ...data.choices,
        abilities: {
          method: "roll",
          base: {},
          bonus: data.choices.abilities.bonus,
          rolled,
        },
      },
    };
    return save(c, body.revision, next, "edit");
  });

  // What the assistant shows for this draft: steps, options and recommendations.
  app.get("/:id/assistant", load, (c) => {
    if (!may(c, "edit")) return c.json(forbidden, 403);
    if (c.get("record").status !== "draft") return c.json(conflict, 409);
    return c.json(assistantView(c.get("data"), catalog));
  });

  // «¿Qué puedo hacer en mi turno?» (PV-2): what this sheet allows right now.
  app.get("/:id/turn", load, (c) => {
    if (!may(c, "edit")) return c.json(forbidden, 403);
    if (c.get("record").status !== "ready") return c.json(conflict, 409);
    return c.json(turnHelp(c.get("data"), catalog));
  });

  // The quick path: takes the recommendation for everything still to be chosen.
  app.post("/:id/recommend", load, async (c) => {
    if (!may(c, "edit")) return c.json(forbidden, 403);
    const body = await parseBody(c, revisionSchema);
    if (!body) return c.json(invalid, 400);
    if (c.get("record").status !== "draft") return c.json(conflict, 409);
    const next = applyRecommendations(c.get("data"), catalog);
    return save(c, body.revision, next, "edit");
  });

  app.post("/:id/finish", load, async (c) => {
    if (!may(c, "edit")) return c.json(forbidden, 403);
    const body = await parseBody(c, revisionSchema);
    if (!body) return c.json(invalid, 400);
    const data = c.get("data");
    if (c.get("record").status !== "draft") return c.json(conflict, 409);
    const issues = validateCharacter(data, catalog);
    if (issues.length > 0) {
      return c.json({ error: "incomplete", issues }, 422);
    }
    const next: CharacterData = {
      ...data,
      state: stateSchema.parse(startingInventory(data, catalog)),
    };
    return save(c, body.revision, next, "finish", { status: "ready" });
  });

  // What happens during a game: damage, uses, rests, inventory.
  app.post("/:id/play", load, async (c) => {
    if (!may(c, "edit")) return c.json(forbidden, 403);
    const body = await parseBody(c, playSchema);
    if (!body) return c.json(invalid, 400);
    if (c.get("record").status !== "ready") return c.json(conflict, 409);
    const result = applyPlay(c.get("data"), catalog, body.action, secureRoller);
    if (!result.ok) return c.json({ error: result.error }, 422);
    return save(c, body.revision, result.data, "play");
  });

  app.post("/:id/undo", load, async (c) => {
    if (!may(c, "edit")) return c.json(forbidden, 403);
    const body = await parseBody(c, revisionSchema);
    if (!body) return c.json(invalid, 400);
    const user = c.get("user");
    // Only what the caller is looking at: someone else may have written since.
    const result = await characters.undo(
      c.get("record").id,
      body.revision,
      user.id,
      canUndoAnyChange(userActor(user), {
        ownerId: c.get("record").ownerId,
        memberRole: c.get("memberRole"),
      }),
    );
    if (!result.ok) {
      if (result.reason === "not_found") return c.json(notFound, 404);
      if (result.reason === "forbidden") return c.json(forbidden, 403);
      return c.json({ error: result.reason }, 409);
    }
    await announce(result.character, result.character.roomId);
    return c.json(await view(result.character, user), 200);
  });

  app.put("/:id/room", load, async (c) => {
    if (!may(c, "own")) return c.json(forbidden, 403);
    const body = await parseBody(c, moveSchema);
    if (!body) return c.json(invalid, 400);
    if (body.roomId && !(await canJoin(c.get("user").id, body.roomId))) {
      return c.json(notFound, 404);
    }
    return save(c, body.revision, c.get("data"), "move", {
      roomId: body.roomId,
    });
  });

  // A copy is a new draft with the same choices and no state, outside any room.
  app.post("/:id/duplicate", load, async (c) => {
    if (!may(c, "own")) return c.json(forbidden, 403);
    const { state: _state, ...data } = c.get("data");
    const record = await characters.create({
      ownerId: c.get("user").id,
      systemId: characterModel.systemId,
      schemaVersion: SCHEMA_VERSION,
      data: { ...data, name: `${data.name} (copia)`.slice(0, 60) },
    });
    return c.json({ id: record.id }, 201);
  });

  app.delete("/:id", load, async (c) => {
    if (!may(c, "own")) return c.json(forbidden, 403);
    const record = c.get("record");
    await characters.delete(record.id);
    await announce(record, record.roomId);
    return c.body(null, 204);
  });

  return app;
}

/** `/api/rooms/:roomId/characters`: the sheets of the table, filtered by who asks. */
export function roomCharacterRoutes(deps: CharacterDeps) {
  const app = new Hono<RoomEnv>();
  const { characters, rooms, catalog } = deps;

  app.get(
    "/:roomId/characters",
    requireUser(deps.auth, deps.users),
    roomAccess(rooms),
    async (c) => {
      const actor = userActor(c.get("user"));
      const memberRole = c.get("role");
      const list = await characters.listByRoom(c.get("room").id);
      return c.json(
        list.flatMap<ReturnType<typeof listItem> | ReturnType<typeof summary>>(
          (record) => {
            const access = characterAccess(actor, {
              ownerId: record.ownerId,
              memberRole,
            });
            const data = readCharacter(record);
            if (access === "full") return [listItem(record, data, catalog)];
            if (access === "summary" && record.status === "ready") {
              return [summary(record, data, catalog)];
            }
            return [];
          },
        ),
      );
    },
  );

  return app;
}
