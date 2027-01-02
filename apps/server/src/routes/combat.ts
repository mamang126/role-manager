import {
  addCombatants,
  adoptTokens,
  canRollHidden,
  combatantName,
  emptyCombat,
  followTokens,
  freeSquares,
  gmCombatView,
  gmName,
  linkToken,
  moveCombatant,
  parseFormula,
  passTurn,
  pruneCombat,
  publicCombatView,
  removeCombatant,
  rollTerms,
  setInitiative,
  startCombat,
  tokenInSight,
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
  type SceneChangeResult,
  type ScenesRepository,
  type UsersRepository,
} from "@role-manager/db";
import {
  COMBAT_LIMITS,
  combatActionSchema,
  combatAttackSchema,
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
  attackOutcome,
  criticalFormula,
  deriveSheet,
  monsterSquares,
  SCHEMA_VERSION,
  type Monster,
  type MonsterEntry,
  type PlayAction,
} from "@role-manager/system-dnd5e";
import type { Catalog } from "@role-manager/system-dnd5e/content";
import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import type { Auth } from "../auth";
import type { BoardHub, BoardWatch, TouchScene } from "../board-hub";
import type { ConnectionRegistry } from "../connections";
import { readDungeon } from "../dungeon-record";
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
  scenes: ScenesRepository;
  /** Writes on tokens go through the board, so whoever watches it hears of them. */
  board: Pick<BoardHub, "edit">;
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

/** The red of the palette of tokens in the web. */
const MONSTER_COLOR = "#dc2626";

/** The letter a token goes by while its creature has no number: 1 for «(A)». */
function letterOf(name: string): number | undefined {
  const found = /\(([A-Z])\)$/.exec(name);
  return found ? found[1]!.charCodeAt(0) - 64 : undefined;
}

/** What the table sees of a room with no combat. */
const NOTHING = JSON.stringify([null, []]);

type Place = { sceneId: string; x: number; y: number };

function written(result: SceneChangeResult) {
  if (result.ok) return;
  throw result.reason === "limit"
    ? new CombatError(422, "limit")
    : new CombatError(409, "conflict");
}

export function createCombatService(deps: CombatDeps) {
  const { characters, combat, catalog, hub, connections, scenes } = deps;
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

  /**
   * Changes the combat in one transaction. `change` returns the new one, or `null` to end
   * it; a combat with nobody in it ends too.
   */
  async function mutate(
    roomId: string,
    change: (current: Combat, sheets: CombatCharacters) => Combat | null,
  ): Promise<void> {
    const sheets = await charactersOf(roomId);
    await combat.update(roomId, (data) => {
      const current = pruneCombat(parseCombat(data), sheets);
      const changed = change(current, sheets);
      const next = changed && changed.combatants.length > 0 ? changed : null;
      return { data: next && combatSchema.parse(next), result: undefined };
    });
  }

  /** A scene of the room with what says whether the table sees each token. */
  async function boardOf(roomId: string, sceneId: string) {
    const record = await scenes.get(sceneId);
    if (!record || record.roomId !== roomId) return undefined;
    return {
      shown: record.shown,
      dungeon: readDungeon(record),
      tokens: await scenes.listTokens(sceneId),
    };
  }

  /** The scenes where the creatures of a combat have, or had, their tokens. */
  async function boardsOf(roomId: string, current: Combat) {
    const ids = new Set(current.combatants.flatMap((c) => c.sceneId ?? []));
    const boards = new Map<string, Awaited<ReturnType<typeof boardOf>>>();
    for (const id of ids) boards.set(id, await boardOf(roomId, id));
    return boards;
  }

  type Boards = Awaited<ReturnType<typeof boardsOf>>;

  const tokenOf = (boards: Boards, c: Combatant) =>
    boards.get(c.sceneId ?? "")?.tokens.find((t) => t.id === c.tokenId);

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
    const boards = await boardsOf(roomId, current);
    return gmCombatView(
      current,
      sheets,
      (id) => monsters.get(id)?.armorClass ?? 10,
      (c) => tokenOf(boards, c)?.hidden ?? false,
    );
  }

  /** The public view, with the tokens of each one among those on the table. */
  async function viewOfTable(
    roomId: string,
    current: Combat,
    sheets: CombatCharacters,
    viewerId?: string,
  ) {
    const shown = await scenes.getShown(roomId);
    const board = shown && (await boardOf(roomId, shown.id));
    return publicCombatView(current, sheets, viewerId, (c) =>
      (board ? board.tokens : [])
        .filter(
          (t) =>
            (c.kind === "character"
              ? t.characterId === c.characterId
              : t.id === c.tokenId) && tokenInSight(board!.dungeon, t),
        )
        .map((t) => t.id),
    );
  }

  async function publicView(roomId: string, viewerId?: string) {
    const { sheets, combat: current } = await read(roomId);
    return (await viewOfTable(roomId, current, sheets, viewerId)) ?? null;
  }

  /** What players and screens can tell of a combat, to know when to notify them. */
  async function tableSees(roomId: string): Promise<string> {
    const { sheets, combat: current } = await read(roomId);
    return JSON.stringify([
      (await viewOfTable(roomId, current, sheets)) ?? null,
      // Each player is told whether their own character still has to roll.
      current.combatants
        .filter((x) => x.kind === "character" && x.initiative === null)
        .map((x) => x.id),
    ]);
  }

  /**
   * Follows a change of the board, of the combat or of both (D-93): the creatures with a
   * token are as visible as their token, and the token goes by their name in the combat.
   */
  async function watch(roomId: string): Promise<BoardWatch> {
    const initial = await combat.get(roomId);
    const existed = initial !== undefined;
    const before = existed ? await tableSees(roomId) : NOTHING;
    // Who has lost its token, and what was on those maps before the change: only a piece
    // that appears now can be theirs again, never one prepared there beforehand.
    const old = new Set<string>();
    const lost = parseCombat(initial).combatants.filter((c) => !c.tokenId);
    for (const id of new Set(lost.flatMap((c) => c.sceneId ?? []))) {
      for (const token of await scenes.listTokens(id)) old.add(token.id);
    }
    return {
      async settle() {
        const stored = parseCombat(await combat.get(roomId));
        if (!stored.combatants.some((c) => c.sceneId)) return [];
        const boards = await boardsOf(roomId, stored);
        return combat.update(roomId, (data) => {
          const linked = adoptTokens(parseCombat(data), (id) =>
            (boards.get(id)?.tokens ?? []).filter((t) => !old.has(t.id)),
          );
          const next = followTokens(linked, (c) => {
            const board = boards.get(c.sceneId!);
            const token = tokenOf(boards, c);
            if (!board || !token) return undefined;
            return board.shown && tokenInSight(board.dungeon, token);
          });
          const renames = next.combatants.flatMap((c) => {
            const token = c.tokenId ? tokenOf(boards, c) : undefined;
            if (!token) return [];
            const name = gmName(next, c, new Map());
            return name === token.name
              ? []
              : [{ sceneId: c.sceneId!, tokenId: token.id, name }];
          });
          return { data: combatSchema.parse(next), result: renames };
        });
      },
      async finish() {
        const exists = (await combat.get(roomId)) !== undefined;
        if (!exists && !existed) return;
        const after = exists ? await tableSees(roomId) : NOTHING;
        await announce(roomId, before !== after);
      },
    };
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
  }

  /** Takes a token off the map, if it and its scene are still there. */
  async function removeToken(c: Combatant, touch: TouchScene) {
    if (!c.tokenId || !(await touch(c.sceneId!))) return;
    const record = await scenes.get(c.sceneId!);
    const result = await scenes.removeToken(
      c.sceneId!,
      c.tokenId,
      record!.revision,
    );
    if (!result.ok && result.reason !== "not_found") written(result);
  }

  async function updateToken(
    c: Combatant,
    changes: { hidden?: boolean; name?: string },
    touch: TouchScene,
  ) {
    if (!c.tokenId || !(await touch(c.sceneId!))) return;
    const record = await scenes.get(c.sceneId!);
    const result = await scenes.updateToken(
      c.sceneId!,
      c.tokenId,
      record!.revision,
      changes,
    );
    if (!result.ok && result.reason !== "not_found") written(result);
  }

  function findMonster(monsterId: string | undefined): Monster {
    const monster = monsters.get(monsterId ?? "");
    if (!monster) throw new CombatError(404, "not_found");
    return monster;
  }

  /** New tokens for a creature, in free squares around the point asked for. */
  async function addTokens(
    monster: Monster,
    { sceneId, x, y }: Place,
    count: number,
    hidden: boolean,
    touch: TouchScene,
    /** Tells apart on the map those that are not in a fight yet. */
    lettered = false,
  ): Promise<string[]> {
    const scene = await touch(sceneId);
    if (!scene) throw new CombatError(404, "not_found");
    const there = await scenes.listTokens(sceneId);
    const used = new Set(
      there
        .filter((t) => t.monsterId === monster.id)
        .map((t) => letterOf(t.name)),
    );
    const nextName = () => {
      if (!lettered) return monster.name.es;
      let tag = 1;
      while (used.has(tag)) tag += 1;
      used.add(tag);
      return tag > 26
        ? monster.name.es
        : `${monster.name.es} (${String.fromCharCode(64 + tag)})`;
    };
    const squares = freeSquares({
      center: { x, y },
      cells: monsterSquares(monster),
      count,
      grid: {
        size: scene.gridSize,
        offsetX: scene.gridOffsetX,
        offsetY: scene.gridOffsetY,
      },
      occupied: there,
    });
    const ids: string[] = [];
    for (const square of squares) {
      const record = await scenes.get(sceneId);
      const result = await scenes.addToken(sceneId, record!.revision, {
        ...square,
        name: nextName(),
        color: MONSTER_COLOR,
        hidden,
        characterId: null,
        assetId: null,
        monsterId: monster.id,
      });
      if (result.ok) ids.push(result.token.id);
      else written(result);
    }
    return ids;
  }

  const blank = {
    number: null,
    hidden: false,
    initiative: null,
    surprised: false,
    conditions: [],
  };

  /** One more creature of the bestiary, not in the turns yet. */
  const creature = (monster: Monster, hidden: boolean): Combatant => ({
    ...blank,
    id: crypto.randomUUID(),
    kind: "monster",
    monsterId: monster.id,
    name: monster.name.es,
    hidden,
    initiativeBonus: monster.initiative.bonus,
    hitPoints: { max: monster.hitPoints.average, damage: 0, temp: 0 },
  });

  function append(current: Combat, list: Combatant[]): Combat {
    if (current.combatants.length + list.length > COMBAT_LIMITS.combatants) {
      throw new CombatError(422, "limit");
    }
    return addCombatants(current, list);
  }

  /** The part of an action that is only a change of the combat. */
  function changed(
    current: Combat,
    sheets: CombatCharacters,
    action: CombatAction,
  ): Combat | null {
    switch (action.type) {
      case "addCharacters": {
        const present = new Set(current.combatants.map((c) => c.characterId));
        return append(
          current,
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
        const target = find(current, action.id);
        return updateCombatant(current, action.id, {
          ...action,
          // With a token, it is the token that is hidden or shown.
          ...(target.tokenId ? { hidden: undefined } : {}),
        });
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
      // These are all done by `apply`.
      case "addMonsters":
      case "prepareMonsters":
      case "addFromScene":
      case "place":
        return current;
    }
  }

  /** One action, inside the queue of the board of the room. */
  async function apply(
    roomId: string,
    userId: string,
    action: CombatAction,
    touch: TouchScene,
  ): Promise<void> {
    const target = async (id: string) => find((await read(roomId)).combat, id);
    switch (action.type) {
      case "damage":
      case "heal":
      case "condition": {
        if (
          action.type === "condition" &&
          !catalog.get("condition", action.conditionId)
        ) {
          throw new CombatError(404, "not_found");
        }
        const found = await target(action.id);
        if (found.kind !== "character") break;
        const play: PlayAction =
          action.type === "condition"
            ? { type: "condition", id: action.conditionId, on: action.on }
            : { type: action.type, amount: action.amount };
        return playCharacter(roomId, userId, found.characterId!, play);
      }
      case "addMonsters": {
        const monster = findMonster(action.monsterId);
        const { place } = action;
        // One with a token stays out of sight until the token is looked at.
        const creatures = Array.from({ length: action.count }, () =>
          creature(monster, place ? true : action.hidden),
        );
        // Whether they fit is asked before anything is put on the map.
        append((await read(roomId)).combat, creatures);
        const tokens =
          place &&
          (await addTokens(monster, place, action.count, action.hidden, touch));
        return mutate(roomId, (current) =>
          append(
            current,
            creatures.map((c, i) =>
              tokens
                ? { ...c, sceneId: place!.sceneId, tokenId: tokens[i]! }
                : c,
            ),
          ),
        );
      }
      case "prepareMonsters": {
        const monster = findMonster(action.monsterId);
        await addTokens(
          monster,
          action.place,
          action.count,
          action.hidden,
          touch,
          true,
        );
        return;
      }
      case "addFromScene": {
        const { sceneId } = action;
        if (!(await touch(sceneId))) throw new CombatError(404, "not_found");
        const { sheets, combat: current } = await read(roomId);
        const taken = new Set(
          current.combatants.flatMap((c) => c.tokenId ?? []),
        );
        const wanted = action.tokenIds && new Set(action.tokenIds);
        // Each keeps the letter its token has on the map, if no other has it.
        const letters = new Set(
          current.combatants
            .filter((c) => c.number === null)
            .map((c) => `${c.name}|${c.tag}`),
        );
        const joining = (await scenes.listTokens(sceneId))
          .flatMap((token) => {
            const monster = monsters.get(token.monsterId ?? "");
            if (!monster || taken.has(token.id)) return [];
            if (wanted && !wanted.has(token.id)) return [];
            const tag = letterOf(token.name);
            const free = tag && !letters.has(`${monster.name.es}|${tag}`);
            if (free) letters.add(`${monster.name.es}|${tag}`);
            const next: Combatant = {
              ...creature(monster, true),
              sceneId,
              tokenId: token.id,
              ...(free ? { tag } : {}),
            };
            return [next];
          })
          // Those with a letter first, so that no other is given theirs.
          .sort((a, b) => (a.tag ?? 99) - (b.tag ?? 99));
        if (joining.length === 0) throw new CombatError(404, "not_found");
        const present = new Set(current.combatants.map((c) => c.characterId));
        const characterIds = action.characters
          ? [...sheets.keys()].filter((id) => !present.has(id))
          : [];
        const add = (to: Combat, list: CombatCharacters) => {
          const party =
            characterIds.length > 0
              ? changed(to, list, { type: "addCharacters", characterIds })!
              : to;
          return append(party, joining);
        };
        // Whether they fit is asked before anything is shown to the table.
        add(current, sheets);
        if (action.reveal) {
          for (const c of joining) {
            await updateToken(c, { hidden: false }, touch);
          }
        }
        return mutate(roomId, add);
      }
      case "place": {
        const found = await target(action.id);
        const monster = findMonster(found.monsterId);
        const { sceneId } = action.place;
        if (found.tokenId && found.sceneId === sceneId) return;
        // The token it had on another map comes with it, hidden or not as it was.
        const old = found.tokenId
          ? (await boardOf(roomId, found.sceneId!))?.tokens.find(
              (t) => t.id === found.tokenId,
            )
          : undefined;
        const [tokenId] = await addTokens(
          monster,
          action.place,
          1,
          old ? old.hidden : found.hidden,
          touch,
        );
        await removeToken(found, touch);
        return mutate(roomId, (current) =>
          linkToken(current, action.id, sceneId, tokenId!),
        );
      }
      case "update": {
        const found = await target(action.id);
        if (action.hidden !== undefined) {
          await updateToken(found, { hidden: action.hidden }, touch);
        }
        break;
      }
      case "remove":
        await removeToken(await target(action.id), touch);
        break;
      case "end":
        for (const c of (await read(roomId)).combat.combatants) {
          if (action.removeTokens) await removeToken(c, touch);
          // A letter of the game master's would tell the table there were others.
          else if (c.number === null) {
            await updateToken(c, { name: c.name! }, touch);
          }
        }
        break;
    }
    await mutate(roomId, (current, sheets) => changed(current, sheets, action));
  }

  /** What the game master asked for. */
  const act = (roomId: string, userId: string, action: CombatAction) =>
    deps.board.edit(roomId, (touch) => apply(roomId, userId, action, touch));

  return {
    act,
    gmView,
    publicView,
    watch,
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
      await deps.board.edit(roomId, () =>
        mutate(roomId, (current) => {
          const found = current.combatants.find(waiting);
          return found ? setInitiative(current, found.id, total) : current;
        }),
      );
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

  /**
   * Throws dice for a creature and shows them as any other roll of the room. `undefined` if
   * the request id was already used somewhere else.
   */
  async function throwFor(
    roomId: string,
    userId: string,
    { combat, combatant }: { combat: Combat; combatant: Combatant },
    thrown: {
      requestId: string;
      label: {
        kind: "attack" | "damage" | "save";
        id?: string;
        name?: string;
      };
      formula: string;
      bonus?: number;
      mode: RollMode;
      hidden: boolean;
    },
  ) {
    const parsed = parseFormula(thrown.formula);
    if (!parsed.ok) throw new CombatError(422, parsed.error);
    const bonus = thrown.bonus ?? 0;
    const saved = await deps.rolls.add({
      roomId,
      userId,
      characterId: null,
      // A hidden creature never rolls in the open.
      hidden: thrown.hidden || combatant.hidden,
      requestId: thrown.requestId,
      data: {
        label: thrown.label,
        characterName:
          combatant.number === null
            ? combatant.name!
            : combatantName(combat, combatant, new Map()),
        formula: thrown.formula,
        ...rollTerms(parsed.terms, thrown.mode),
        parts: bonus === 0 ? [] : [{ value: bonus, source: "statBlock" }],
        seed: crypto.getRandomValues(new Uint32Array(1))[0] ?? 0,
      },
    });
    if (saved.roll.roomId !== roomId) return undefined;
    if (saved.created) await publishRoll(deps, saved.roll);
    return { view: rollView(saved.roll, userId), created: saved.created };
  }

  /** An attack against someone in the combat: the roll, whether it hits and the damage. */
  app.post("/:roomId/combat/attack", ...guard, async (c) => {
    if (!canRollHidden(c.get("role"))) return c.json(forbidden, 403);
    const body = await parseBody(c, combatAttackSchema);
    if (!body) return c.json(invalid, 400);
    const roomId = c.get("room").id;
    const userId = c.get("user").id;
    const { combat, sheets } = await service.read(roomId);
    const find = (id: string) => combat.combatants.find((x) => x.id === id);
    const combatant = find(body.combatantId);
    const target = find(body.targetId);
    const monster = service.monster(combatant?.monsterId ?? "");
    const entry = monster && entriesOf(monster, body.section)[body.index];
    const options = new Set(body.options);
    // Extra damage the source only gives with advantage goes in by itself.
    if (body.mode === "advantage") {
      entry?.damage?.forEach((d, i) => d.ifAdvantage && options.add(i));
    }
    const damage = [...options].map((option) => entry?.damage?.[option]);
    if (!combatant || !target || target === combatant || !entry) {
      return c.json(notFound, 404);
    }
    const bonus = entry.attack;
    // An entry with no damage can still be an attack.
    if (bonus === undefined || (entry.damage && damage.some((d) => !d))) {
      return c.json(notFound, 404);
    }
    const armorClass =
      target.kind === "character"
        ? sheets.get(target.characterId!)!.armorClass
        : (service.monster(target.monsterId!)?.armorClass ?? 10);
    const attacker = { combat, combatant };
    try {
      const attack = await throwFor(roomId, userId, attacker, {
        requestId: body.requestId,
        label: { kind: "attack", name: entry.name },
        formula: `1d20${signed(bonus)}`,
        bonus,
        mode: body.mode,
        hidden: body.hidden,
      });
      if (!attack) return c.json({ error: "conflict" }, 409);
      const outcome = attackOutcome(
        attack.view.natural,
        attack.view.total,
        armorClass,
      );
      const amounts = damage.filter((d) => d !== undefined);
      let dealt;
      if (amounts.length > 0 && (outcome === "hit" || outcome === "critical")) {
        const formula = amounts.map((d) => d.formula).join("+");
        const thrown = await throwFor(roomId, userId, attacker, {
          requestId: `${body.requestId}-dmg`,
          label: { kind: "damage", name: entry.name },
          formula: outcome === "critical" ? criticalFormula(formula) : formula,
          mode: "normal",
          hidden: body.hidden,
        });
        if (!thrown) return c.json({ error: "conflict" }, 409);
        dealt = {
          roll: thrown.view,
          types: [...new Set(amounts.flatMap((d) => d.types))],
        };
      }
      return c.json(
        {
          outcome,
          armorClass,
          attack: attack.view,
          ...(dealt ? { damage: dealt } : {}),
        },
        attack.created ? 201 : 200,
      );
    } catch (error) {
      if (!(error instanceof CombatError)) throw error;
      return c.json({ error: error.code }, error.status);
    }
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
        // Only an attack can be a critical hit.
        formula =
          roll.critical && entry.attack !== undefined
            ? criticalFormula(damage.formula)
            : damage.formula;
      }
    }
    try {
      const thrown = await throwFor(
        roomId,
        userId,
        { combat, combatant },
        {
          requestId: body.requestId,
          label,
          formula,
          bonus,
          mode: body.mode,
          hidden: body.hidden,
        },
      );
      if (!thrown) return c.json({ error: "conflict" }, 409);
      return c.json(thrown.view, thrown.created ? 201 : 200);
    } catch (error) {
      if (!(error instanceof CombatError)) throw error;
      return c.json({ error: error.code }, error.status);
    }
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
