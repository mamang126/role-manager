import {
  canCharacter,
  canRollHidden,
  canSeeRoll,
  parseFormula,
  rollTerms,
} from "@role-manager/core";
import {
  hashToken,
  type CharactersRepository,
  type DisplaysRepository,
  type RollRecord,
  type RollsRepository,
  type RoomsRepository,
  type UsersRepository,
} from "@role-manager/db";
import {
  rollCheckSchema,
  rollFor,
  type CheckRoll,
} from "@role-manager/system-dnd5e";
import type { Catalog } from "@role-manager/system-dnd5e/content";
import { DICE_COLOR_NAMES, type DiceColor } from "@role-manager/protocol";
import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import { z } from "zod";
import type { Auth } from "../auth";
import type { ConnectionRegistry } from "../connections";
import { requireUser, userActor, type Env } from "../http";
import type { RoomHub } from "../room-hub";
import { parseBody, readCharacter } from "./characters";
import { roomAccess, type RoomEnv } from "./room-access";

export interface RollDeps {
  auth: Auth;
  users: UsersRepository;
  rooms: RoomsRepository;
  characters: CharactersRepository;
  rolls: RollsRepository;
  catalog: Catalog;
  hub: RoomHub;
  connections: ConnectionRegistry;
  /** A player rolled initiative from their sheet: the combat of the room takes it. */
  onInitiative?: (
    roomId: string,
    characterId: string,
    total: number,
  ) => Promise<void>;
}

const id = z.string().min(1).max(100);
const rollSchema = z
  .strictObject({
    /** Chosen by the client, the same on every retry of one throw. */
    // No «:», which marks the ids the server makes for reveals.
    requestId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
    characterId: id.optional(),
    /** For a free roll. With a character, the roll goes to its room. */
    roomId: id.optional(),
    check: rollCheckSchema.optional(),
    formula: z.string().max(100).optional(),
    mode: z.enum(["normal", "advantage", "disadvantage"]).default("normal"),
    hidden: z.boolean().default(false),
    color: z.enum(DICE_COLOR_NAMES).optional(),
  })
  .refine((b) => (b.check === undefined) !== (b.formula === undefined), {
    message: "Either a check or a formula",
  })
  .refine((b) => b.check === undefined || b.characterId !== undefined, {
    message: "A check needs a character",
  });

/** What a roll keeps besides who and where. */
interface RollData {
  label?: CheckRoll["label"];
  characterName?: string;
  formula: string;
  mode: "normal" | "advantage" | "disadvantage";
  color?: DiceColor;
  terms: ReturnType<typeof rollTerms>["terms"];
  total: number;
  natural?: number;
  parts: CheckRoll["parts"];
  /** For the animation; it says nothing about the result. */
  seed: number;
}

/** The roll as sent to the browser. Built field by field, for this viewer. */
export function rollView(
  record: Pick<
    RollRecord,
    "id" | "userId" | "userName" | "hidden" | "revealed" | "createdAt"
  > & { data: unknown },
  viewerId: string,
) {
  const data = record.data as RollData;
  return {
    id: record.id,
    userName: record.userName,
    mine: record.userId === viewerId,
    hidden: record.hidden,
    revealed: record.revealed,
    createdAt: record.createdAt,
    ...data,
  };
}

/** Tells those who may see a new roll. */
export function publishRoll(
  deps: Pick<RollDeps, "hub" | "connections">,
  record: RollRecord,
) {
  const event = {
    type: "roll.new",
    roomId: record.roomId,
    rollId: record.id,
  } as const;
  // The screens of the table are not members: they are told apart, by the same rule.
  if (canSeeRoll("display", record)) {
    deps.connections.notifyDisplays(record.roomId, JSON.stringify(event));
  }
  return deps.hub.publish(event, (_userId, role) => canSeeRoll(role, record));
}

/** `POST /api/rolls`: from a sheet or free. The dice are thrown here. */
export function rollRoutes(deps: RollDeps) {
  const app = new Hono<Env>();
  const { characters, rolls, rooms, catalog } = deps;
  app.use("*", requireUser(deps.auth, deps.users));

  app.post("/", async (c) => {
    const body = await parseBody(c, rollSchema);
    if (!body) return c.json({ error: "invalid_request" }, 400);
    const user = c.get("user");
    const notFound = () => c.json({ error: "not_found" }, 404);

    let roomId = body.roomId;
    let check: CheckRoll | undefined;
    let characterName: string | undefined;
    if (body.characterId) {
      const record = await characters.get(body.characterId);
      if (!record) return notFound();
      const memberRole = record.roomId
        ? await rooms.getMemberRole(record.roomId, user.id)
        : undefined;
      const resource = { ownerId: record.ownerId, memberRole };
      if (!canCharacter(userActor(user), "edit", resource)) return notFound();
      if (record.status !== "ready") return c.json({ error: "conflict" }, 409);
      // A roll with a sheet goes to the room the sheet is in, and nowhere else.
      if (roomId && roomId !== record.roomId) return notFound();
      roomId = record.roomId ?? undefined;
      const data = readCharacter(record);
      characterName = data.name;
      if (body.check) {
        check = rollFor(data, catalog, body.check);
        if (!check) return notFound();
      }
    }

    const role = roomId
      ? await rooms.getMemberRole(roomId, user.id)
      : undefined;
    if (roomId && !role) return notFound();
    if (body.hidden && !canRollHidden(role)) {
      return c.json({ error: "forbidden" }, 403);
    }

    if (roomId) {
      const served = await rolls.findByRequest(user.id, body.requestId);
      if (served) {
        // A retry asks for the same throw; anything else under that id is a mistake.
        const before = served.data as unknown as RollData;
        const same =
          served.roomId === roomId &&
          served.characterId === (body.characterId ?? null) &&
          served.hidden === body.hidden &&
          before.mode === body.mode &&
          before.label?.kind === check?.label.kind &&
          (body.formula === undefined || before.formula === body.formula);
        if (!same) return c.json({ error: "conflict" }, 409);
        return c.json(rollView(served, user.id), 200);
      }
    }

    const formula = check?.formula ?? body.formula ?? "";
    const parsed = parseFormula(formula);
    if (!parsed.ok) return c.json({ error: parsed.error }, 400);
    const result = rollTerms(parsed.terms, body.mode);
    const data: RollData = {
      ...(check ? { label: check.label } : {}),
      ...(characterName ? { characterName } : {}),
      formula,
      ...(body.color ? { color: body.color } : {}),
      ...result,
      parts: check?.parts ?? [],
      seed: crypto.getRandomValues(new Uint32Array(1))[0] ?? 0,
    };

    // Outside a room there is no table to tell and nothing to keep.
    if (!roomId) {
      return c.json(
        rollView(
          {
            id: body.requestId,
            userId: user.id,
            userName: user.name,
            hidden: false,
            revealed: false,
            createdAt: Date.now(),
            data,
          },
          user.id,
        ),
        201,
      );
    }
    const { roll, created } = await rolls.add({
      roomId,
      userId: user.id,
      characterId: body.characterId ?? null,
      hidden: body.hidden,
      requestId: body.requestId,
      data,
    });
    if (created) {
      await publishRoll(deps, roll);
      if (
        data.label?.kind === "initiative" &&
        body.characterId &&
        !body.hidden
      ) {
        await deps.onInitiative?.(roomId, body.characterId, data.total);
      }
    }
    return c.json(rollView(roll, user.id), created ? 201 : 200);
  });

  return app;
}

/** `/api/rooms/:roomId/rolls`: the history, filtered by who asks. */
export function roomRollRoutes(deps: RollDeps) {
  const app = new Hono<RoomEnv>();
  const { rolls, rooms } = deps;
  const guard = [
    requireUser(deps.auth, deps.users),
    roomAccess(rooms),
  ] as const;

  app.get("/:roomId/rolls", ...guard, async (c) => {
    const userId = c.get("user").id;
    const list = await rolls.list(c.get("room").id, {
      includeHidden: canRollHidden(c.get("role")),
    });
    return c.json(
      list
        .filter((r) => canSeeRoll(c.get("role"), r))
        .map((r) => rollView(r, userId)),
    );
  });

  // Showing a hidden roll broadcasts it as a new one: nothing points back to when it was made.
  app.post("/:roomId/rolls/:rollId/reveal", ...guard, async (c) => {
    if (!canRollHidden(c.get("role"))) {
      return c.json({ error: "forbidden" }, 403);
    }
    const original = await rolls.get(c.req.param("rollId"));
    if (!original || original.roomId !== c.get("room").id || !original.hidden) {
      return c.json({ error: "not_found" }, 404);
    }
    const { roll, created } = await rolls.add({
      roomId: original.roomId,
      userId: original.userId,
      characterId: original.characterId,
      hidden: false,
      requestId: `reveal:${original.id}`,
      data: original.data,
    });
    await rolls.markRevealed(original.id);
    if (created) await publishRoll(deps, roll);
    return c.json(rollView(roll, c.get("user").id), created ? 201 : 200);
  });

  return app;
}

/** How many of the last public rolls a screen may ask for. */
const DISPLAY_ROLLS = 10;

/**
 * A roll as a screen of the table gets it: what is read from across the room, and nothing
 * about accounts or sheets. A screen cannot ask for the manual, so names come resolved.
 */
function tableView(record: RollRecord, catalog: Catalog) {
  const data = record.data as unknown as RollData;
  const { label } = data;
  const vocabulary: Record<string, string> | undefined =
    label?.kind === "skill"
      ? catalog.vocabulary.skills
      : label?.kind === "ability" || label?.kind === "save"
        ? catalog.vocabulary.abilities
        : undefined;
  const subject = vocabulary ? vocabulary[label?.id ?? ""] : label?.name;
  const dice = data.terms.flatMap((term) =>
    term.kind === "dice"
      ? term.dice.map((die) => ({ ...die, sign: term.sign }))
      : [],
  );
  const thrown = dice.reduce(
    (sum, die) => sum + (die.kept ? die.sign * die.value : 0),
    0,
  );
  return {
    id: record.id,
    name: data.characterName || record.userName,
    ...(label ? { kind: label.kind } : {}),
    ...(subject ? { subject } : {}),
    formula: data.formula,
    mode: data.mode,
    ...(data.color ? { color: data.color } : {}),
    dice: dice.map(({ faces, value, kept }) => ({ faces, value, kept })),
    modifier: data.total - thrown,
    total: data.total,
    ...(data.natural !== undefined ? { natural: data.natural } : {}),
  };
}

export interface DisplayRollDeps {
  displays: DisplaysRepository;
  rolls: RollsRepository;
  catalog: Catalog;
  /** Cookie of a paired screen's credential. */
  displayCookie: string;
}

/** `GET /api/displays/rolls`: the last public rolls of the screen's room. */
export function displayRollRoutes(deps: DisplayRollDeps) {
  const app = new Hono();
  app.get("/rolls", async (c) => {
    const credential = getCookie(c, deps.displayCookie);
    const display = credential
      ? await deps.displays.getByCredentialHash(hashToken(credential))
      : undefined;
    if (!display || display.revokedAt !== null) {
      return c.json({ error: "unauthorized" }, 401);
    }
    const list = await deps.rolls.list(display.roomId, {
      includeHidden: false,
      limit: DISPLAY_ROLLS,
    });
    return c.json(
      list
        .filter((r) => canSeeRoll("display", r))
        .map((r) => tableView(r, deps.catalog)),
      200,
      { "cache-control": "no-store" },
    );
  });
  return app;
}
