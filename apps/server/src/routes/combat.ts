import {
  addCombatants,
  canRollHidden,
  combatantName,
  emptyCombat,
  gmCombatView,
  moveCombatant,
  parseFormula,
  passTurn,
  pruneCombat,
  publicCombatView,
  removeCombatant,
  rollTerms,
  setInitiative,
  startCombat,
  updateCombatant,
  type CombatCharacters,
  type RollMode,
} from "@role-manager/core";
import {
  hashToken,
  type CharactersRepository,
  type CombatRepository,
  type DisplaysRepository,
  type JsonValue,
  type RollsRepository,
  type RoomsRepository,
  type UsersRepository,
} from "@role-manager/db";
import {
  COMBAT_LIMITS,
  combatActionSchema,
  combatRollSchema,
  combatSchema,
  type Combat,
  type Combatant,
  type CombatAction,
} from "@role-manager/protocol";
import {
  afterDamage,
  afterHeal,
  applyPlay,
  deriveSheet,
  SCHEMA_VERSION,
  type Monster,
  type MonsterEntry,
  type PlayAction,
} from "@role-manager/system-dnd5e";
import type { Catalog } from "@role-manager/system-dnd5e/content";
import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import type { Auth } from "../auth";
import type { ConnectionRegistry } from "../connections";
import { requireUser, type Env } from "../http";
import type { RoomHub } from "../room-hub";
import { parseBody, readCharacter } from "./characters";
import { publishRoll, rollView } from "./rolls";
import { roomAccess, type RoomEnv } from "./room-access";

export interface CombatDeps {
  auth: Auth;
  users: UsersRepository;
  rooms: RoomsRepository;
  characters: CharactersRepository;
  combat: CombatRepository;
  rolls: RollsRepository;
  displays: DisplaysRepository;
  catalog: Catalog;
  bestiary: readonly Monster[];
  hub: RoomHub;
  connections: ConnectionRegistry;
  /** Cookie of a paired screen's credential. */
  displayCookie: string;
}

/** Ends a change with an answer for the caller; nothing is written. */
class CombatError extends Error {
  constructor(
    readonly status: 404 | 409 | 422,
    readonly code: string,
  ) {
    super(code);
  }
}

const parseCombat = (data: JsonValue | undefined): Combat =>
  data === undefined ? emptyCombat() : combatSchema.parse(data);

/** A die of the server, with the disadvantage of a surprised creature. */
function rollD20(bonus: number, mode: RollMode): number {
  const parsed = parseFormula("1d20");
  if (!parsed.ok) throw new Error("1d20 does not parse");
  return rollTerms(parsed.terms, mode).total + bonus;
}

const signed = (n: number) => (n === 0 ? "" : n > 0 ? `+${n}` : `${n}`);

export function createCombatService(deps: CombatDeps) {
  const { characters, combat, catalog, hub, connections } = deps;
  const monsters = new Map(deps.bestiary.map((m) => [m.id, m]));

  /** The ready sheets of the room, with what a combat needs of them. */
  async function charactersOf(roomId: string): Promise<CombatCharacters> {
    const list = await characters.listByRoom(roomId);
    return new Map(
      list
        .filter((record) => record.status === "ready")
        .map((record) => {
          const data = readCharacter(record);
          const sheet = deriveSheet(data, catalog);
          const max = sheet.hitPoints.total;
          return [
            record.id,
            {
              name: data.name,
              ownerId: record.ownerId,
              hitPoints: {
                max,
                current: Math.max(0, max - (data.state?.damage ?? 0)),
                temp: data.state?.tempHp ?? 0,
              },
              armorClass: sheet.armorClass.total,
              initiativeBonus: sheet.initiative.total,
              conditions: data.state?.conditions ?? [],
            },
          ];
        }),
    );
  }

  /** Tells the room. Players and screens only hear of it when what they see changed. */
  async function announce(roomId: string, table: boolean) {
    const event = { type: "combat.changed", roomId } as const;
    if (table) connections.notifyDisplays(roomId, JSON.stringify(event));
    await hub.publish(event, (_userId, role) => table || role === "gm");
  }

  /** What players and screens can tell of a combat, to know when to notify them. */
  const tableSees = (c: Combat | null, sheets: CombatCharacters) =>
    JSON.stringify([
      (c && publicCombatView(c, sheets)) ?? null,
      // Each player is told whether their own character still has to roll.
      c?.combatants
        .filter((x) => x.kind === "character" && x.initiative === null)
        .map((x) => x.id) ?? [],
    ]);

  /**
   * Changes the combat in one transaction. `change` returns the new one, or `null` to end
   * it; a combat with nobody in it ends too.
   */
  async function mutate(
    roomId: string,
    change: (current: Combat, sheets: CombatCharacters) => Combat | null,
  ): Promise<void> {
    const sheets = await charactersOf(roomId);
    const table = await combat.update(roomId, (data) => {
      const stored = parseCombat(data);
      const current = pruneCombat(stored, sheets);
      const changed = change(current, sheets);
      const next = changed && changed.combatants.length > 0 ? changed : null;
      return {
        data: next && combatSchema.parse(next),
        result: tableSees(current, sheets) !== tableSees(next, sheets),
      };
    });
    await announce(roomId, table);
  }

  async function read(roomId: string) {
    const [sheets, data] = await Promise.all([
      charactersOf(roomId),
      combat.get(roomId),
    ]);
    return { sheets, combat: pruneCombat(parseCombat(data), sheets) };
  }

  async function gmView(roomId: string) {
    const { sheets, combat: current } = await read(roomId);
    if (current.combatants.length === 0) return null;
    return gmCombatView(
      current,
      sheets,
      (id) => monsters.get(id)?.armorClass ?? 10,
    );
  }

  async function publicView(roomId: string, viewerId?: string) {
    const { sheets, combat: current } = await read(roomId);
    return publicCombatView(current, sheets, viewerId) ?? null;
  }

  function find(current: Combat, id: string): Combatant {
    const found = current.combatants.find((c) => c.id === id);
    if (!found) throw new CombatError(404, "not_found");
    return found;
  }

  /** Damage, healing and conditions of a character go to its sheet, not to the combat. */
  async function playCharacter(
    roomId: string,
    userId: string,
    characterId: string,
    action: PlayAction,
  ) {
    const record = await characters.get(characterId);
    if (!record || record.roomId !== roomId || record.status !== "ready") {
      throw new CombatError(404, "not_found");
    }
    const sheets = await charactersOf(roomId);
    const before = parseCombat(await combat.get(roomId));
    const result = applyPlay(readCharacter(record), catalog, action, () => 1);
    if (!result.ok) throw new CombatError(422, result.error);
    const saved = await characters.update(
      record.id,
      record.revision,
      { data: result.data, schemaVersion: SCHEMA_VERSION },
      { userId, kind: "play" },
    );
    if (!saved.ok) throw new CombatError(409, "conflict");
    await hub.publish(
      { type: "character.changed", roomId, characterId },
      () => true,
    );
    const after = await charactersOf(roomId);
    await announce(
      roomId,
      tableSees(pruneCombat(before, sheets), sheets) !==
        tableSees(pruneCombat(before, after), after),
    );
  }

  /** What the game master asked for. Everything but the sheets happens in one transaction. */
  async function act(roomId: string, userId: string, action: CombatAction) {
    if (
      action.type === "damage" ||
      action.type === "heal" ||
      action.type === "condition"
    ) {
      if (
        action.type === "condition" &&
        !catalog.get("condition", action.conditionId)
      ) {
        throw new CombatError(404, "not_found");
      }
      const target = find((await read(roomId)).combat, action.id);
      if (target.kind === "character") {
        const play: PlayAction =
          action.type === "condition"
            ? { type: "condition", id: action.conditionId, on: action.on }
            : { type: action.type, amount: action.amount };
        return playCharacter(roomId, userId, target.characterId!, play);
      }
    }

    await mutate(roomId, (current, sheets) => {
      const add = (list: Combatant[]) => {
        if (
          current.combatants.length + list.length >
          COMBAT_LIMITS.combatants
        ) {
          throw new CombatError(422, "limit");
        }
        return addCombatants(current, list);
      };
      const blank = {
        id: "",
        number: null,
        hidden: false,
        initiative: null,
        surprised: false,
        conditions: [],
      };
      switch (action.type) {
        case "addMonsters": {
          const monster = monsters.get(action.monsterId);
          if (!monster) throw new CombatError(404, "not_found");
          return add(
            Array.from({ length: action.count }, () => ({
              ...blank,
              id: crypto.randomUUID(),
              kind: "monster" as const,
              monsterId: monster.id,
              name: monster.name.es,
              hidden: action.hidden,
              initiativeBonus: monster.initiative.bonus,
              hitPoints: {
                max: monster.hitPoints.average,
                damage: 0,
                temp: 0,
              },
            })),
          );
        }
        case "addCharacters": {
          const present = new Set(current.combatants.map((c) => c.characterId));
          return add(
            [...new Set(action.characterIds)]
              .filter((id) => !present.has(id))
              .map((characterId) => {
                const sheet = sheets.get(characterId);
                if (!sheet) throw new CombatError(404, "not_found");
                return {
                  ...blank,
                  id: crypto.randomUUID(),
                  kind: "character" as const,
                  characterId,
                  initiativeBonus: sheet.initiativeBonus,
                };
              }),
          );
        }
        case "remove":
          find(current, action.id);
          return removeCombatant(current, action.id);
        case "update": {
          find(current, action.id);
          return updateCombatant(current, action.id, action);
        }
        case "setInitiative":
          find(current, action.id);
          return setInitiative(current, action.id, action.value);
        case "rollInitiative": {
          // Identical creatures share one roll (rule «estructura-de-un-combate»).
          const groups = new Map<string, number>();
          let next = current;
          for (const c of current.combatants) {
            if (c.initiative !== null) continue;
            if (c.kind === "character" && action.scope === "monsters") continue;
            const bonus =
              c.kind === "character"
                ? sheets.get(c.characterId!)!.initiativeBonus
                : c.initiativeBonus;
            const key = `${c.monsterId ?? c.id}|${c.surprised}`;
            const total =
              groups.get(key) ??
              rollD20(bonus, c.surprised ? "disadvantage" : "normal");
            groups.set(key, total);
            next = setInitiative(next, c.id, total);
          }
          return next;
        }
        case "move":
          find(current, action.id);
          return moveCombatant(current, action.id, action.direction);
        case "start": {
          const started = startCombat(current);
          if (!started) throw new CombatError(422, "missing_initiative");
          return started;
        }
        case "next":
        case "previous":
          if (
            action.round !== current.round ||
            action.turnId !== current.turnId
          ) {
            throw new CombatError(409, "conflict");
          }
          return passTurn(current, action.type === "next" ? 1 : -1);
        case "damage":
        case "heal": {
          const target = find(current, action.id);
          const { max, damage, temp } = target.hitPoints!;
          const apply = action.type === "damage" ? afterDamage : afterHeal;
          const after = apply({ max, damage, tempHp: temp }, action.amount);
          return updateCombatant(current, action.id, {
            hitPoints: { max, damage: after.damage, temp: after.tempHp },
          });
        }
        case "condition": {
          const target = find(current, action.id);
          const rest = target.conditions.filter(
            (id) => id !== action.conditionId,
          );
          return updateCombatant(current, action.id, {
            conditions: action.on ? [...rest, action.conditionId] : rest,
          });
        }
        case "end":
          return null;
      }
    });
  }

  return {
    act,
    gmView,
    publicView,
    /** The initiative a player rolled from their sheet, if the combat was waiting for it. */
    async initiativeRolled(
      roomId: string,
      characterId: string,
      total: number,
    ): Promise<void> {
      const waiting = (c: Combatant) =>
        c.characterId === characterId && c.initiative === null;
      const stored = parseCombat(await combat.get(roomId));
      if (!stored.combatants.some(waiting)) return;
      await mutate(roomId, (current) => {
        const found = current.combatants.find(waiting);
        return found ? setInitiative(current, found.id, total) : current;
      });
    },
    /** A sheet changed: screens do not hear of sheets, so they are told to look again. */
    async sheetChanged(roomId: string, characterId: string): Promise<void> {
      const stored = parseCombat(await combat.get(roomId));
      if (!stored.combatants.some((c) => c.characterId === characterId)) return;
      connections.notifyDisplays(
        roomId,
        JSON.stringify({ type: "combat.changed", roomId }),
      );
    },
    monster: (id: string) => monsters.get(id),
    read,
  };
}

export type CombatService = ReturnType<typeof createCombatService>;

function entriesOf(
  monster: Monster,
  section: "traits" | "actions" | "bonusActions" | "reactions" | "legendary",
): readonly MonsterEntry[] {
  return section === "legendary"
    ? (monster.legendary?.actions ?? [])
    : monster[section];
}

/** `/api/rooms/:roomId/combat` and `/bestiary`. Only the game master changes anything. */
export function combatRoutes(deps: CombatDeps, service: CombatService) {
  const app = new Hono<RoomEnv>();
  const guard = [
    requireUser(deps.auth, deps.users),
    roomAccess(deps.rooms),
  ] as const;
  const forbidden = { error: "forbidden" } as const;
  const invalid = { error: "invalid_request" } as const;
  const notFound = { error: "not_found" } as const;

  app.get("/:roomId/combat", ...guard, async (c) => {
    const roomId = c.get("room").id;
    const view =
      c.get("role") === "gm"
        ? await service.gmView(roomId)
        : await service.publicView(roomId, c.get("user").id);
    return c.json({ combat: view }, 200, { "cache-control": "no-store" });
  });

  app.post("/:roomId/combat", ...guard, async (c) => {
    if (c.get("role") !== "gm") return c.json(forbidden, 403);
    const action = await parseBody(c, combatActionSchema);
    if (!action) return c.json(invalid, 400);
    const roomId = c.get("room").id;
    try {
      await service.act(roomId, c.get("user").id, action);
    } catch (error) {
      if (!(error instanceof CombatError)) throw error;
      return c.json({ error: error.code }, error.status);
    }
    return c.json({ combat: await service.gmView(roomId) });
  });

  /** A roll with a stat block: attack, damage or saving throw. */
  app.post("/:roomId/combat/roll", ...guard, async (c) => {
    if (!canRollHidden(c.get("role"))) return c.json(forbidden, 403);
    const body = await parseBody(c, combatRollSchema);
    if (!body) return c.json(invalid, 400);
    const roomId = c.get("room").id;
    const userId = c.get("user").id;
    const { combat } = await service.read(roomId);
    const combatant = combat.combatants.find((x) => x.id === body.combatantId);
    const monster = service.monster(combatant?.monsterId ?? "");
    if (!combatant || !monster) return c.json(notFound, 404);

    const { roll } = body;
    let formula: string;
    let bonus = 0;
    let label: {
      kind: "attack" | "damage" | "save";
      id?: string;
      name?: string;
    };
    if (roll.kind === "save") {
      bonus = monster.abilities[roll.ability].save;
      formula = `1d20${signed(bonus)}`;
      label = { kind: "save", id: roll.ability };
    } else {
      const entry = entriesOf(monster, roll.section)[roll.index];
      if (!entry) return c.json(notFound, 404);
      label = { kind: roll.kind, name: entry.name };
      if (roll.kind === "attack") {
        if (entry.attack === undefined) return c.json(notFound, 404);
        bonus = entry.attack;
        formula = `1d20${signed(bonus)}`;
      } else {
        const damage = entry.damage?.[roll.option];
        if (!damage) return c.json(notFound, 404);
        // A critical hit throws the dice twice (term/critico); only attacks have them.
        formula =
          roll.critical && entry.attack !== undefined
            ? damage.formula.replace(
                /(\d+)d/g,
                (_, count: string) => `${Number(count) * 2}d`,
              )
            : damage.formula;
      }
    }
    const parsed = parseFormula(formula);
    if (!parsed.ok) return c.json({ error: parsed.error }, 422);

    // A hidden creature never rolls in the open.
    const hidden = body.hidden || combatant.hidden;
    const saved = await deps.rolls.add({
      roomId,
      userId,
      characterId: null,
      hidden,
      requestId: body.requestId,
      data: {
        label,
        characterName:
          combatant.number === null
            ? combatant.name!
            : combatantName(combat, combatant, new Map()),
        formula,
        ...rollTerms(parsed.terms, body.mode),
        parts: bonus === 0 ? [] : [{ value: bonus, source: "statBlock" }],
        seed: crypto.getRandomValues(new Uint32Array(1))[0] ?? 0,
      },
    });
    if (saved.roll.roomId !== roomId) {
      return c.json({ error: "conflict" }, 409);
    }
    if (saved.created) await publishRoll(deps, saved.roll);
    return c.json(rollView(saved.roll, userId), saved.created ? 201 : 200);
  });

  // The bestiary is for the game master of the room (F5-2).
  app.get("/:roomId/bestiary", ...guard, (c) => {
    if (c.get("role") !== "gm") return c.json(forbidden, 403);
    return c.json(
      deps.bestiary.map((m) => ({
        id: m.id,
        name: m.name.es,
        challenge: m.challenge,
        armorClass: m.armorClass,
        hitPoints: m.hitPoints.average,
      })),
    );
  });

  app.get("/:roomId/bestiary/:monsterId", ...guard, (c) => {
    if (c.get("role") !== "gm") return c.json(forbidden, 403);
    const monster = service.monster(c.req.param("monsterId"));
    return monster ? c.json(monster) : c.json(notFound, 404);
  });

  return app;
}

/** `GET /api/displays/combat`: the turn order of the screen's room. */
export function displayCombatRoutes(deps: CombatDeps, service: CombatService) {
  const app = new Hono<Env>();
  app.get("/combat", async (c) => {
    const credential = getCookie(c, deps.displayCookie);
    const display = credential
      ? await deps.displays.getByCredentialHash(hashToken(credential))
      : undefined;
    if (!display || display.revokedAt !== null) {
      return c.json({ error: "unauthorized" }, 401);
    }
    return c.json({ combat: await service.publicView(display.roomId) }, 200, {
      "cache-control": "no-store",
    });
  });
  return app;
}
