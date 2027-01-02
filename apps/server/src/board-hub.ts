import {
  applyDungeonChange,
  can,
  diffScene,
  initialDungeonState,
  INITIAL_AUDIENCE_SEQ,
  sceneCreated,
  sceneSnapshot,
  tokenInSight,
  type Actor,
  type Audience,
  type AudienceSeq,
  type BoardScene,
} from "@role-manager/core";
import {
  SceneAssetError,
  SceneLimitError,
  SceneParentError,
  sceneViewRect,
  type DisplaysRepository,
  type RoomsRepository,
  type SceneChangeResult,
  type SceneRecord,
  type ScenesRepository,
  type UsersRepository,
} from "@role-manager/db";
import {
  CLOSE_CODES,
  DUNGEON_CELL,
  type BoardAcceptedEvent,
  type BoardChangeIntent,
  type BoardEmptyEvent,
  type BoardIntent,
  type BoardRejectedEvent,
  type BoardRejectionReason,
  type DisplayViewIntent,
  type DungeonSetIntent,
  type SceneCreateIntent,
  type SceneDuplicateIntent,
  type SceneListEvent,
  type SceneRemoveIntent,
  type SceneRemovedEvent,
  type SceneReorderIntent,
  type SceneReorderedEvent,
  type SceneShowIntent,
  type SceneShownEvent,
  type TokenDragIntent,
  type TokenDraggedEvent,
} from "@role-manager/protocol";
import { readDungeon } from "./dungeon-record";
import { readPlaces } from "./places-record";
import type { HubSocket } from "./room-hub";
import { createDragThrottle, type DragThrottle } from "./socket-limits";

/*
 * The board over the live channel (D-64): receive, authorize, save, broadcast.
 *
 * - Every operation on a room runs in one queue per room: read before, write with the
 *   revision the client had, read after, compare with `diffScene`, number, send. Nothing
 *   of two intents interleaves, so the numbers (`seq`) of each audience follow the order
 *   in which messages leave.
 * - What each socket receives is built in `core` for its audience. The audience is read
 *   again from the database for every send: a member removed or whose role changed, or a
 *   revoked display, is closed instead of served.
 * - Counters live in memory, per scene and audience. After a restart they start again at
 *   zero, and every client gets a snapshot when it reconnects.
 */

/** Who looks at the board through a socket. */
export type BoardViewer =
  { kind: "user"; userId: string } | { kind: "display"; displayId: string };

interface Seat {
  socket: HubSocket;
  viewer: BoardViewer;
  roomId: string;
  /** Fixed when joining. If it would change, the socket is closed and must reconnect. */
  audience: Audience;
  drags: DragThrottle;
}

/** A token that must go by another name (D-93). */
export interface TokenRename {
  sceneId: string;
  tokenId: string;
  name: string;
}

/** Someone who follows what happens on the board of a room: the combat. */
export interface BoardWatch {
  /** After a change and before anyone hears of it: the names the tokens must have now. */
  settle(): Promise<TokenRename[]>;
  /** Once everyone has the board: tells whoever needs to look again. */
  finish(): Promise<void>;
}

/** Loads a scene of the room before writing on it, so that the change can be told. */
export type TouchScene = (sceneId: string) => Promise<BoardScene | undefined>;

export interface BoardHubDeps {
  /** Called before each change of the board, with the room as it was. */
  watch?: (roomId: string) => Promise<BoardWatch>;
  scenes: ScenesRepository;
  rooms: RoomsRepository;
  users: UsersRepository;
  displays: DisplaysRepository;
  /** Whether the socket's session is still valid; whoever answers false closes it. */
  alive: (socket: HubSocket) => Promise<boolean>;
  now?: () => number;
}

export interface BoardHub {
  /**
   * Starts sending the board of `roomId` to the socket and sends the current state. The
   * caller has already checked that the viewer belongs to the room. Returns false, sending
   * nothing, if it no longer does.
   */
  join(
    socket: HubSocket,
    viewer: BoardViewer,
    roomId: string,
  ): Promise<boolean>;
  leave(socket: HubSocket): void;
  /** An intent from a socket. Anything not allowed is ignored without an answer. */
  handle(socket: HubSocket, intent: BoardIntent): Promise<void>;
  /**
   * A change made on behalf of the game master from outside the socket. `task` writes with
   * the repository, after touching each scene it writes on, and the caller checked that it
   * may. It runs in the queue of the room like any other change.
   */
  edit(
    roomId: string,
    task: (touch: TouchScene) => Promise<void>,
  ): Promise<void>;
}

/** A scene with its elements as `core` reads it. */
interface Loaded {
  record: SceneRecord;
  board: BoardScene;
}

const CACHE_LIMIT = 64;

/** A new scene starts with a usable grid; the game master lines it up with the map (F4-7). */
const DEFAULT_GRID_SIZE = 70;

export function createBoardHub(deps: BoardHubDeps): BoardHub {
  const { scenes, rooms, users, displays } = deps;
  const now = deps.now ?? Date.now;
  const seats = new Map<HubSocket, Seat>();
  const seqs = new Map<string, AudienceSeq>();
  /** Last state read of each scene. Valid while its revision is the stored one. */
  const cache = new Map<string, BoardScene>();
  const queues = new Map<string, Promise<void>>();

  /** Runs `task` after everything queued for the room. */
  function serial(roomId: string, task: () => Promise<void>): Promise<void> {
    const previous = queues.get(roomId) ?? Promise.resolve();
    const next = previous.then(task, task).catch((error: unknown) => {
      console.error("board: an operation failed", error);
    });
    queues.set(roomId, next);
    void next.then(() => {
      if (queues.get(roomId) === next) queues.delete(roomId);
    });
    return next;
  }

  const seqOf = (sceneId: string) => seqs.get(sceneId) ?? INITIAL_AUDIENCE_SEQ;

  function close(seat: Seat, reason: string) {
    seats.delete(seat.socket);
    try {
      seat.socket.close?.(CLOSE_CODES.forbidden, reason);
    } catch {
      // Already closing.
    }
  }

  function send(seat: Seat, message: unknown) {
    try {
      seat.socket.send(JSON.stringify(message));
    } catch {
      seats.delete(seat.socket);
    }
  }

  /** The audience a viewer has now, read from the database. */
  async function audienceOf(
    viewer: BoardViewer,
    roomId: string,
  ): Promise<Audience | undefined> {
    if (viewer.kind === "display") {
      const display = await displays.get(viewer.displayId);
      const ok =
        display && display.revokedAt === null && display.roomId === roomId;
      return ok ? "display" : undefined;
    }
    const role = await rooms.getMemberRole(roomId, viewer.userId);
    return role === "gm" ? "gm" : role === "player" ? "player" : undefined;
  }

  /**
   * Whether the seat may receive now, closing it if not. Asked before every send: what
   * was true when it joined may not be any longer.
   */
  async function check(seat: Seat): Promise<boolean> {
    if (seats.get(seat.socket) !== seat) return false;
    if (!(await deps.alive(seat.socket))) {
      seats.delete(seat.socket);
      return false;
    }
    const audience = await audienceOf(seat.viewer, seat.roomId);
    if (audience === undefined) {
      close(
        seat,
        seat.viewer.kind === "display"
          ? "display_revoked"
          : "removed_from_room",
      );
      return false;
    }
    if (audience !== seat.audience) {
      // A view of another audience cannot continue a stream: reconnect for a snapshot.
      close(seat, "role_changed");
      return false;
    }
    return true;
  }

  /** The seats of a room that may receive now, by audience. */
  async function audiences(roomId: string) {
    const out: Record<Audience, Seat[]> = { gm: [], player: [], display: [] };
    for (const seat of [...seats.values()]) {
      if (seat.roomId !== roomId) continue;
      if (await check(seat)) out[seat.audience].push(seat);
    }
    return out;
  }

  /** Whether the seat may change the board, decided by `core`. */
  async function mayEdit(seat: Seat): Promise<boolean> {
    if (!(await check(seat))) return false;
    let actor: Actor;
    if (seat.viewer.kind === "display") {
      actor = { kind: "display", roomId: seat.roomId };
    } else {
      const user = await users.get(seat.viewer.userId);
      if (!user) return false;
      actor = {
        kind: "user",
        userId: user.id,
        instanceRole: user.role,
        active: user.active,
      };
    }
    const memberRole =
      seat.viewer.kind === "user"
        ? await rooms.getMemberRole(seat.roomId, seat.viewer.userId)
        : undefined;
    return can(actor, "room.board.edit", { roomId: seat.roomId, memberRole });
  }

  async function load(sceneId: string): Promise<Loaded | undefined> {
    const record = await scenes.get(sceneId);
    if (!record) {
      cache.delete(sceneId);
      seqs.delete(sceneId);
      return undefined;
    }
    // Where it hangs is not part of the revision: deleting the parent changes it.
    const hangs = { parentId: record.parentId, placeId: record.parentPlaceId };
    const cached = cache.get(sceneId);
    if (cached && cached.revision === record.revision) {
      return { record, board: { ...cached, ...hangs } };
    }
    const [tokens, drawings] = await Promise.all([
      scenes.listTokens(sceneId),
      scenes.listDrawings(sceneId),
    ]);
    const board: BoardScene = {
      id: record.id,
      roomId: record.roomId,
      name: record.name,
      mapAssetId: record.mapAssetId,
      viewRect: sceneViewRect(record),
      gridSize: record.gridSize,
      gridOffsetX: record.gridOffsetX,
      gridOffsetY: record.gridOffsetY,
      gridVisible: record.gridVisible,
      dungeon: readDungeon(record),
      places: readPlaces(record),
      ...hangs,
      revision: record.revision,
      tokens,
      drawings,
    };
    if (cache.size >= CACHE_LIMIT) cache.clear();
    cache.set(sceneId, board);
    return { record, board };
  }

  /** A scene of this room, or nothing: one of another room is treated as missing. */
  async function loadInRoom(roomId: string, sceneId: string) {
    const loaded = await load(sceneId);
    return loaded && loaded.record.roomId === roomId ? loaded : undefined;
  }

  // ---------------------------------------------------------------------------
  // Whole state
  // ---------------------------------------------------------------------------

  /** What the table (players and displays) should hold now: the shown scene, or nothing. */
  async function sendTable(seat: Seat, shown: SceneRecord | undefined) {
    if (seat.audience === "gm") return;
    const loaded = shown ? await loadInRoom(seat.roomId, shown.id) : undefined;
    if (!loaded) {
      const empty: BoardEmptyEvent = {
        type: "board.empty",
        roomId: seat.roomId,
      };
      send(seat, empty);
      return;
    }
    send(
      seat,
      sceneSnapshot(
        loaded.board,
        seat.audience,
        seqOf(loaded.board.id)[seat.audience],
      ),
    );
  }

  /** The game master: which scene is shown, and a scene (the one asked for, or the shown one). */
  async function sendGm(seat: Seat, sceneId: string | undefined) {
    const shown = await scenes.getShown(seat.roomId);
    const list: SceneListEvent = {
      type: "scene.list",
      roomId: seat.roomId,
      scenes: (await scenes.listByRoom(seat.roomId)).map(
        ({ id, name, parentId, parentPlaceId }) => ({
          id,
          name,
          ...(parentId ? { parentId } : {}),
          ...(parentId && parentPlaceId !== null
            ? { placeId: parentPlaceId }
            : {}),
        }),
      ),
    };
    send(seat, list);
    const shownEvent: SceneShownEvent = {
      type: "scene.shown",
      roomId: seat.roomId,
      sceneId: shown?.id ?? null,
    };
    send(seat, shownEvent);
    const target = sceneId ?? shown?.id;
    const loaded = target ? await loadInRoom(seat.roomId, target) : undefined;
    if (loaded) {
      send(seat, sceneSnapshot(loaded.board, "gm", seqOf(loaded.board.id).gm));
    }
  }

  async function sync(seat: Seat, sceneId: string | undefined) {
    if (!(await check(seat))) return;
    if (seat.audience === "gm") await sendGm(seat, sceneId);
    else await sendTable(seat, await scenes.getShown(seat.roomId));
  }

  // ---------------------------------------------------------------------------
  // Changes
  // ---------------------------------------------------------------------------

  function write(
    intent: BoardChangeIntent | DisplayViewIntent | DungeonSetIntent,
    before: BoardScene,
  ): Promise<SceneChangeResult> {
    const { sceneId } = intent;
    const current = before.revision;
    // The zone of the screen may be sent without a revision: it is a setting, not an edit
    // that can clash with another.
    const rev = intent.expectedRevision ?? current;
    switch (intent.type) {
      case "display.view":
        return scenes.update(sceneId, rev, { viewRect: intent.rect });
      case "dungeon.set": {
        const { dungeon } = before;
        const state =
          dungeon &&
          applyDungeonChange(dungeon.data, dungeon.state, intent.change);
        if (!state) {
          return Promise.resolve({ ok: false, reason: "not_found" });
        }
        return scenes.update(sceneId, rev, { dungeonState: state });
      }
      case "token.add":
        return scenes.addToken(sceneId, rev, {
          x: intent.x,
          y: intent.y,
          width: intent.width,
          height: intent.height,
          name: intent.name,
          color: intent.color,
          hidden: intent.hidden,
          characterId: intent.characterId,
          assetId: intent.assetId,
          monsterId: intent.monsterId,
        });
      case "token.move":
        return scenes.updateToken(sceneId, intent.tokenId, rev, {
          x: intent.x,
          y: intent.y,
        });
      case "token.update":
        return scenes.updateToken(sceneId, intent.tokenId, rev, {
          width: intent.width,
          height: intent.height,
          name: intent.name,
          color: intent.color,
          hidden: intent.hidden,
          characterId: intent.characterId,
          assetId: intent.assetId,
        });
      case "token.remove":
        return scenes.removeToken(sceneId, intent.tokenId, rev);
      case "drawing.add":
        return scenes.addDrawing(sceneId, rev, {
          data: intent.data,
          color: intent.color,
          thickness: intent.thickness,
          hidden: intent.hidden,
        });
      case "drawing.update":
        return scenes.updateDrawing(sceneId, intent.drawingId, rev, {
          data: intent.data,
          color: intent.color,
          thickness: intent.thickness,
          hidden: intent.hidden,
        });
      case "drawing.remove":
        return scenes.removeDrawing(sceneId, intent.drawingId, rev);
      case "scene.update":
        // The plan of a dungeon is its own map, on its own grid.
        if (
          before.dungeon &&
          (intent.mapAssetId !== undefined ||
            intent.gridSize !== undefined ||
            intent.gridOffsetX !== undefined ||
            intent.gridOffsetY !== undefined)
        ) {
          return Promise.resolve({ ok: false, reason: "invalid_asset" });
        }
        return scenes.update(sceneId, rev, {
          mapAssetId: intent.mapAssetId,
          gridSize: intent.gridSize,
          gridOffsetX: intent.gridOffsetX,
          gridOffsetY: intent.gridOffsetY,
          gridVisible: intent.gridVisible,
          // The places were marked on the old map: they say nothing about another.
          ...(intent.mapAssetId !== undefined &&
          intent.mapAssetId !== before.mapAssetId
            ? { places: null }
            : {}),
        });
    }
  }

  // ---------------------------------------------------------------------------
  // The watcher
  // ---------------------------------------------------------------------------

  /** A failure of the watcher is logged: the board goes on working without it. */
  async function watchRoom(roomId: string): Promise<BoardWatch | undefined> {
    try {
      return await deps.watch?.(roomId);
    } catch (error) {
      console.error("board: the watcher failed", error);
      return undefined;
    }
  }

  /** Writes the names the watcher asks for, touching the scenes not loaded yet. */
  async function settle(watch: BoardWatch | undefined, touch: TouchScene) {
    try {
      for (const rename of (await watch?.settle()) ?? []) {
        if (!(await touch(rename.sceneId))) continue;
        const record = await scenes.get(rename.sceneId);
        if (!record) continue;
        await scenes.updateToken(
          rename.sceneId,
          rename.tokenId,
          record.revision,
          { name: rename.name },
        );
      }
    } catch (error) {
      console.error("board: the watcher failed", error);
    }
  }

  async function finish(watch: BoardWatch | undefined) {
    try {
      await watch?.finish();
    } catch (error) {
      console.error("board: the watcher failed", error);
    }
  }

  /** Remembers each scene as it was the first time it is touched. */
  function touched(roomId: string) {
    const before = new Map<string, Loaded>();
    const touch: TouchScene = async (sceneId) => {
      if (!before.has(sceneId)) {
        const loaded = await loadInRoom(roomId, sceneId);
        if (loaded) before.set(sceneId, loaded);
      }
      return before.get(sceneId)?.board;
    };
    return { before, touch };
  }

  /**
   * Tells what changed in a scene since `before` without any intent to answer: to the game
   * masters and, unless `table` is false, to the table if the scene is on it.
   */
  async function publish(roomId: string, before: Loaded, table = true) {
    const sceneId = before.record.id;
    const after = await load(sceneId);
    if (!after || after.board.revision === before.board.revision) return;
    const diff = diffScene(before.board, after.board, seqOf(sceneId), {
      shown: table && after.record.shown,
    });
    seqs.set(sceneId, diff.seq);
    const out = await audiences(roomId);
    const accepted: BoardAcceptedEvent = {
      type: "board.accepted",
      roomId,
      sceneId,
      requestId: crypto.randomUUID(),
      revision: after.record.revision,
    };
    for (const gm of out.gm) {
      for (const event of diff.messages.gm) send(gm, event);
      send(gm, accepted);
    }
    for (const player of out.player) {
      for (const event of diff.messages.player) send(player, event);
    }
    for (const display of out.display) {
      for (const event of diff.messages.display) send(display, event);
    }
  }

  function reject(
    seat: Seat,
    intent: { roomId: string; sceneId: string | null; requestId: string },
    reason: BoardRejectionReason,
  ) {
    const rejected: BoardRejectedEvent = {
      type: "board.rejected",
      roomId: intent.roomId,
      sceneId: intent.sceneId,
      requestId: intent.requestId,
      reason,
    };
    send(seat, rejected);
  }

  async function change(
    seat: Seat,
    intent: BoardChangeIntent | DisplayViewIntent | DungeonSetIntent,
  ) {
    // Anyone who may not edit gets no answer at all: not even whether the scene exists.
    if (!(await mayEdit(seat))) return;
    const before = await loadInRoom(seat.roomId, intent.sceneId);
    if (!before) return reject(seat, intent, "not_found");

    const watch = await watchRoom(seat.roomId);
    let result: SceneChangeResult;
    try {
      result = await write(intent, before.board);
    } catch (error) {
      // The protocol is stricter than the repository, so this should not happen. Nothing
      // was written; the client undoes and asks for the scene again.
      console.error("board: a valid intent could not be written", error);
      result = { ok: false, reason: "conflict" };
    }
    if (!result.ok) return reject(seat, intent, result.reason);

    // Names on this scene are told with the change itself; on others, after it.
    const others = touched(seat.roomId);
    await settle(watch, async (sceneId) =>
      sceneId === intent.sceneId ? before.board : others.touch(sceneId),
    );

    const after = await load(intent.sceneId);
    if (!after) return;
    const shown = after.record.shown;
    const out = await audiences(seat.roomId);
    const accepted: BoardAcceptedEvent = {
      type: "board.accepted",
      roomId: seat.roomId,
      sceneId: intent.sceneId,
      requestId: intent.requestId,
      revision: after.record.revision,
    };

    if (before.board.revision + 1 !== result.revision) {
      // Something else wrote in between, so `before` is not what this change started
      // from. Do not guess a difference: everyone gets the whole scene again.
      for (const gm of out.gm) {
        send(gm, sceneSnapshot(after.board, "gm", seqOf(after.board.id).gm));
        send(gm, accepted);
      }
      if (shown) {
        for (const seat of [...out.player, ...out.display]) {
          send(
            seat,
            sceneSnapshot(
              after.board,
              seat.audience,
              seqOf(after.board.id)[seat.audience],
            ),
          );
        }
      }
    } else {
      const diff = diffScene(before.board, after.board, seqOf(intent.sceneId), {
        shown,
      });
      seqs.set(intent.sceneId, diff.seq);
      for (const gm of out.gm) {
        for (const event of diff.messages.gm) send(gm, event);
        send(gm, accepted);
      }
      for (const player of out.player) {
        for (const event of diff.messages.player) send(player, event);
      }
      for (const display of out.display) {
        for (const event of diff.messages.display) send(display, event);
      }
    }
    for (const other of others.before.values()) {
      await publish(seat.roomId, other);
    }
    await finish(watch);
  }

  async function show(seat: Seat, intent: SceneShowIntent) {
    if (!(await mayEdit(seat))) return;
    if (
      intent.sceneId !== null &&
      !(await loadInRoom(seat.roomId, intent.sceneId))
    ) {
      return reject(seat, intent, "not_found");
    }
    const watch = await watchRoom(seat.roomId);
    if (!(await scenes.show(seat.roomId, intent.sceneId))) {
      return reject(seat, intent, "not_found");
    }
    // What comes into view is named before the table gets it; the game masters hear the
    // names as changes of their own.
    const renamed = touched(seat.roomId);
    await settle(watch, renamed.touch);
    for (const before of renamed.before.values()) {
      await publish(seat.roomId, before, false);
    }
    const shown = await scenes.getShown(seat.roomId);
    const out = await audiences(seat.roomId);
    const shownEvent: SceneShownEvent = {
      type: "scene.shown",
      roomId: seat.roomId,
      sceneId: shown?.id ?? null,
    };
    for (const gm of out.gm) send(gm, shownEvent);
    // The table gets the whole scene: nothing it saw before says what changed meanwhile.
    for (const table of [...out.player, ...out.display]) {
      await sendTable(table, shown);
    }
    await finish(watch);
  }

  // ---------------------------------------------------------------------------
  // The list of scenes. Only game masters hear of any of it: a scene that is not on the
  // table does not exist for players and displays, and nothing about it is sent to them.
  // ---------------------------------------------------------------------------

  const refusal = (roomId: string, requestId: string) => ({
    roomId,
    sceneId: null,
    requestId,
  });

  /** Tells every game master about a new scene; `requestId` lets the sender find it. */
  async function announceCreated(
    seat: Seat,
    sceneId: string,
    requestId: string,
  ) {
    const created = await load(sceneId);
    if (!created) return;
    const out = await audiences(seat.roomId);
    const accepted: BoardAcceptedEvent = {
      type: "board.accepted",
      roomId: seat.roomId,
      sceneId,
      requestId,
      revision: created.record.revision,
    };
    for (const gm of out.gm) {
      for (const event of sceneCreated(created.board).messages.gm) {
        send(gm, event);
      }
      send(gm, accepted);
    }
  }

  async function createScene(seat: Seat, intent: SceneCreateIntent) {
    if (!(await mayEdit(seat))) return;
    const { parent } = intent;
    if (parent) {
      const held = await loadInRoom(seat.roomId, parent.sceneId);
      const place = parent.placeId;
      if (
        !held ||
        (place !== undefined && !held.board.places?.some((p) => p.id === place))
      ) {
        return reject(
          seat,
          refusal(seat.roomId, intent.requestId),
          "not_found",
        );
      }
    }
    let created: SceneRecord;
    try {
      const { dungeon } = intent;
      created = await scenes.create(seat.roomId, {
        name: intent.name,
        ...(dungeon
          ? {
              gridSize: DUNGEON_CELL,
              dungeon,
              dungeonState: initialDungeonState(dungeon),
            }
          : {
              mapAssetId: intent.mapAssetId ?? null,
              gridSize: intent.gridSize ?? DEFAULT_GRID_SIZE,
              places: intent.places ?? null,
            }),
        parentId: parent?.sceneId ?? null,
        parentPlaceId: parent?.placeId ?? null,
        gridVisible: intent.gridVisible,
      });
    } catch (error) {
      if (error instanceof SceneLimitError) {
        return reject(seat, refusal(seat.roomId, intent.requestId), "limit");
      }
      if (error instanceof SceneParentError) {
        return reject(
          seat,
          refusal(seat.roomId, intent.requestId),
          "not_found",
        );
      }
      if (error instanceof SceneAssetError) {
        return reject(
          seat,
          refusal(seat.roomId, intent.requestId),
          "invalid_asset",
        );
      }
      throw error;
    }
    await announceCreated(seat, created.id, intent.requestId);
  }

  async function duplicateScene(seat: Seat, intent: SceneDuplicateIntent) {
    if (!(await mayEdit(seat))) return;
    if (!(await loadInRoom(seat.roomId, intent.sceneId))) {
      return reject(seat, intent, "not_found");
    }
    const result = await scenes.duplicate(
      intent.sceneId,
      intent.expectedRevision,
      intent.name,
    );
    if (!result.ok) return reject(seat, intent, result.reason);
    await announceCreated(seat, result.scene.id, intent.requestId);
  }

  async function reorderScenes(seat: Seat, intent: SceneReorderIntent) {
    if (!(await mayEdit(seat))) return;
    const result = await scenes.reorder(seat.roomId, intent.sceneIds);
    if (!result.ok) {
      return reject(
        seat,
        refusal(seat.roomId, intent.requestId),
        result.reason,
      );
    }
    const event: SceneReorderedEvent = {
      type: "scene.reordered",
      roomId: seat.roomId,
      sceneIds: result.scenes.map((scene) => scene.id),
    };
    const out = await audiences(seat.roomId);
    for (const gm of out.gm) send(gm, event);
  }

  async function removeScene(seat: Seat, intent: SceneRemoveIntent) {
    if (!(await mayEdit(seat))) return;
    const before = await loadInRoom(seat.roomId, intent.sceneId);
    if (!before) return reject(seat, intent, "not_found");
    const watch = await watchRoom(seat.roomId);
    const result = await scenes.remove(intent.sceneId, intent.expectedRevision);
    if (!result.ok) return reject(seat, intent, result.reason);
    // Its tokens are gone: whoever followed them lets go, before the table goes empty.
    const others = touched(seat.roomId);
    await settle(watch, others.touch);
    for (const other of others.before.values()) {
      await publish(seat.roomId, other);
    }
    await finish(watch);
    cache.delete(intent.sceneId);
    seqs.delete(intent.sceneId);
    const removed: SceneRemovedEvent = {
      type: "scene.removed",
      roomId: seat.roomId,
      sceneId: intent.sceneId,
    };
    const out = await audiences(seat.roomId);
    for (const gm of out.gm) send(gm, removed);
    if (!before.record.shown) return;
    // The scene on the table is gone: the table goes empty, and the game masters know.
    console.info(
      `board: the shown scene of room ${seat.roomId} was deleted; the table is empty`,
    );
    const shownEvent: SceneShownEvent = {
      type: "scene.shown",
      roomId: seat.roomId,
      sceneId: null,
    };
    for (const gm of out.gm) send(gm, shownEvent);
    for (const table of [...out.player, ...out.display]) {
      await sendTable(table, undefined);
    }
  }

  async function drag(seat: Seat, intent: TokenDragIntent) {
    if (!(await mayEdit(seat))) return;
    const loaded = await loadInRoom(seat.roomId, intent.sceneId);
    const token = loaded?.board.tokens.find((t) => t.id === intent.tokenId);
    // An unknown token is never relayed, not even to the game master.
    if (!loaded || !token) return;
    const event: TokenDraggedEvent = {
      type: "token.dragged",
      roomId: seat.roomId,
      sceneId: intent.sceneId,
      tokenId: intent.tokenId,
      x: intent.x,
      y: intent.y,
    };
    const out = await audiences(seat.roomId);
    for (const gm of out.gm) if (gm !== seat) send(gm, event);
    // The table sees it move only if it can see it, where it was and where it is going.
    const { dungeon } = loaded.board;
    if (
      loaded.record.shown &&
      tokenInSight(dungeon, token) &&
      tokenInSight(dungeon, { ...token, x: intent.x, y: intent.y })
    ) {
      for (const table of [...out.player, ...out.display]) send(table, event);
    }
  }

  return {
    async join(socket, viewer, roomId) {
      let joined = false;
      await serial(roomId, async () => {
        const audience = await audienceOf(viewer, roomId);
        if (!audience) return;
        const seat: Seat = {
          socket,
          viewer,
          roomId,
          audience,
          drags: createDragThrottle(now),
        };
        seats.set(socket, seat);
        joined = true;
        await sync(seat, undefined);
      });
      return joined;
    },

    leave(socket) {
      seats.delete(socket);
    },

    async edit(roomId, task) {
      let failure: { error: unknown } | undefined;
      await serial(roomId, async () => {
        const watch = await watchRoom(roomId);
        const { before, touch } = touched(roomId);
        try {
          await task(touch);
        } catch (error) {
          failure = { error };
        }
        // Whatever was written is told, also after a refusal half way.
        await settle(watch, touch);
        for (const scene of before.values()) await publish(roomId, scene);
        await finish(watch);
      });
      if (failure) throw failure.error;
    },

    async handle(socket, intent) {
      const seat = seats.get(socket);
      // Only for the room the socket watches; anything else is ignored.
      if (!seat || intent.roomId !== seat.roomId) return;
      switch (intent.type) {
        case "board.sync":
          return serial(seat.roomId, () => sync(seat, intent.sceneId));
        case "token.drag":
          // Positions in between are dropped here, before any work.
          if (!seat.drags.allow(intent.sceneId, intent.tokenId)) return;
          return serial(seat.roomId, () => drag(seat, intent));
        case "scene.show":
          return serial(seat.roomId, () => show(seat, intent));
        case "scene.create":
          return serial(seat.roomId, () => createScene(seat, intent));
        case "scene.duplicate":
          return serial(seat.roomId, () => duplicateScene(seat, intent));
        case "scene.reorder":
          return serial(seat.roomId, () => reorderScenes(seat, intent));
        case "scene.remove":
          return serial(seat.roomId, () => removeScene(seat, intent));
        case "display.view":
        case "dungeon.set":
          return serial(seat.roomId, () => change(seat, intent));
        default:
          return serial(seat.roomId, () => change(seat, intent));
      }
    },
  };
}
