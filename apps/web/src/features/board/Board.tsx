import {
  BOARD_MAX_SCENES,
  DUNGEON_CELL,
  type DrawingData,
} from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMapgenText } from "../../i18n/mapgen";
import {
  BoardCanvas,
  type BoardViewControls,
  type DrawingEditing,
  type TokenEditing,
} from "./BoardCanvas";
import { BoardTabs, type BoardTab } from "./BoardTabs";
import type { BoardAudience, BoardConnectionStatus } from "./connection";
import { DrawingPanel } from "./DrawingPanel";
import {
  DEFAULT_DRAWING_COLOR,
  DEFAULT_DRAWING_THICKNESS,
  type BoardTool,
} from "./drawingGeometry";
import { GifPicker, PoweredByGiphy } from "../gifs/GifPicker";
import type { Gif } from "../gifs/giphy";
import { floorBounds, targetAt } from "../mapgen/dungeon/view";
import { DungeonPanel } from "./DungeonPanel";
import { MapGeneration } from "./MapGeneration";
import { hitPlace, type MapRequest } from "./mapPlaces";
import { PlacesPanel } from "./PlacesPanel";
import { useGiphyKey } from "../gifs/media";
import { placeGif } from "../gifs/size";
import { MapPanel } from "./MapPanel";
import { ZonePanel } from "./ZonePanel";
import { SceneList } from "./SceneList";
import { createStepBatcher, type StepBatcher } from "./stepBatcher";
import {
  BIG_STEP_CELLS,
  STEP_CELLS,
  centeredPosition,
  settlePosition,
  stepPosition,
  type GridSpec,
} from "./tokenGeometry";
import { isPendingId } from "./tokenOutbox";
import { TokenPanel } from "./TokenPanel";
import { DRAG_SEND_MS, useBoardConnection } from "./useBoardConnection";
import { RoomCharacters } from "../characters/RoomCharacters";
import { RollHistory } from "../dice/RollHistory";
import { useElementSize } from "./useElementSize";
import { ZOOM_STEP, type GridDraft, type Point } from "./view";
import { useAssetImage } from "./useAssetImage";
import { effectiveZone, letterbox, type ZoneRect } from "./zone";

const KEY_PAN = 60;

/** Connection state in words: it never depends on colour alone (NF-6). */
function ConnectionStatus({
  status,
  quiet,
}: {
  status: BoardConnectionStatus;
  /** A display says nothing while all is well. */
  quiet: boolean;
}) {
  const { t } = useTranslation();
  const text = t(`board.status.${status}`);
  return (
    <p
      role="status"
      aria-label={t("board.status.label")}
      className={
        quiet && status === "connected"
          ? "sr-only"
          : "rounded-md border border-border bg-background px-2 py-1 text-sm font-medium"
      }
    >
      <span aria-hidden="true">{status === "connected" ? "● " : "○ "}</span>
      {text}
    </p>
  );
}

interface BoardProps {
  audience: BoardAudience;
  /** Needed by the game master. A display gets its room from the server. */
  roomId?: string;
  /** Told every time the connection changes (the screen goes back to pairing if it is refused). */
  onStatus?: (status: BoardConnectionStatus) => void;
  /** A new roll of the room, for the screen to show. */
  onRoll?: (rollId: string) => void;
}

/**
 * The board, shared by the game master and the screen. It shows the scene the server sends
 * and nothing else: the display has nothing to touch, and what is hidden never arrives.
 */
export function Board({ audience, roomId, onStatus, onRoll }: BoardProps) {
  const { t } = useTranslation();
  const text = useMapgenText();
  const {
    state,
    scene: shown,
    status,
    actions,
    tokens,
    drawings,
    answer,
    notice,
    canUndo,
    canUndoDrawing,
  } = useBoardConnection(audience, roomId, onRoll);
  useEffect(() => {
    onStatus?.(status);
  }, [status, onStatus]);
  const [hostRef, size] = useElementSize<HTMLDivElement>();
  const controls = useRef<BoardViewControls>(null);
  const isDisplay = audience === "display";
  const { scene: held } = state;
  // The grid being adjusted is drawn at once, before it is saved (game master only).
  const [preview, setPreview] = useState<GridDraft | null>(null);
  // Token being chosen, and where it is drawn while a drag or key presses are in progress.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ id: string; at: Point } | null>(null);
  const [snap, setSnap] = useState(true);
  // Drawing (F4-9): the tool, what the next drawing looks like, and the drawing chosen.
  const [tool, setTool] = useState<BoardTool>("select");
  const [color, setColor] = useState<string>(DEFAULT_DRAWING_COLOR);
  const [thickness, setThickness] = useState<number>(DEFAULT_DRAWING_THICKNESS);
  const [hideNew, setHideNew] = useState(false);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(
    null,
  );
  const [dismissed, setDismissed] = useState<number>();
  const [tab, setTab] = useState<BoardTab>("scenes");
  // The room of a dungeon whose notes are open (game master).
  const [areaId, setAreaId] = useState<number | null>(null);
  const sceneShownId = shown?.sceneId;
  const isDungeon = Boolean(shown?.gmDungeon);
  // The place of a kingdom map that is chosen, and the map generator that is open.
  const [placeId, setPlaceId] = useState<number | null>(null);
  const [request, setRequest] = useState<MapRequest | null>(null);
  const hasPlaces = Boolean(shown?.places);
  useEffect(() => {
    setAreaId(null);
    setPlaceId(null);
  }, [sceneShownId]);
  useEffect(() => {
    if (sceneShownId && !hasPlaces)
      setTab((now) => (now === "places" ? "scenes" : now));
  }, [sceneShownId, hasPlaces]);
  useEffect(() => {
    if (sceneShownId && !isDungeon)
      setTab((now) => (now === "dungeon" ? "scenes" : now));
  }, [sceneShownId, isDungeon]);
  // A rejected change is explained in its panel: bring that panel to the front.
  useEffect(() => {
    if (notice) setTab(notice.subject === "drawings" ? "drawing" : "tokens");
  }, [notice]);
  // The zone of the map the screen shows (F4-12): the one being edited, marked on this board,
  // and whether a rectangle is being drawn on it with the pointer.
  const [dragged, setDragged] = useState<ZoneRect | null>(null);
  const [picking, setPicking] = useState(false);
  const zonePreview = picking ? dragged : null;
  const giphyKey = useGiphyKey(audience, roomId);
  const [gifDraft, setGifDraft] = useState<{
    id: string;
    data: Extract<DrawingData, { kind: "gif" }>;
  } | null>(null);
  const [picked, setPicked] = useState<{ rect: ZoneRect; n: number } | null>(
    null,
  );
  const zonePick = useMemo(
    () =>
      picking
        ? {
            onRect: setDragged,
            onPick: (rect: ZoneRect) =>
              setPicked((old) => ({ rect, n: (old?.n ?? 0) + 1 })),
            onDone: () => {
              setPicking(false);
              setDragged(null);
            },
          }
        : undefined,
    [picking],
  );
  const mapImage = useAssetImage(shown?.mapAssetId);
  const scene = useMemo(() => {
    if (!shown) return shown;
    let next = shown;
    if (preview) {
      next = {
        ...next,
        gridSize: preview.size,
        gridOffsetX: preview.offsetX,
        gridOffsetY: preview.offsetY,
        // A hidden grid is drawn while it is being adjusted.
        gridVisible: true,
      };
    }
    if (draft) {
      next = {
        ...next,
        tokens: next.tokens.map((token) =>
          token.id === draft.id ? { ...token, ...draft.at } : token,
        ),
      };
    }
    if (gifDraft) {
      next = {
        ...next,
        drawings: next.drawings.map((item) =>
          item.id === gifDraft.id ? { ...item, data: gifDraft.data } : item,
        ),
      };
    }
    return next;
  }, [shown, preview, draft, gifDraft]);

  // A display shows only the zone the game master chose, as large as it fits, with bars if
  // the proportions differ. With no zone (or one off the map) it shows the whole map.
  // With no zone chosen, a dungeon is framed around what has been uncovered.
  const plan = shown?.dungeon;
  const zone =
    isDisplay && shown
      ? plan && !shown.viewRect
        ? floorBounds(plan)
        : effectiveZone(
            shown.viewRect,
            plan
              ? {
                  width: plan.width * DUNGEON_CELL,
                  height: plan.height * DUNGEON_CELL,
                }
              : mapImage
                ? {
                    width: mapImage.naturalWidth,
                    height: mapImage.naturalHeight,
                  }
                : null,
          )
      : null;
  const box = zone ? letterbox(zone, size) : null;

  const grid: GridSpec = {
    size: scene?.gridSize ?? 70,
    offsetX: scene?.gridOffsetX ?? 0,
    offsetY: scene?.gridOffsetY ?? 0,
  };
  // There is nothing to snap to on a map whose grid is hidden.
  const gridHidden = shown?.gridVisible === false;
  const snapping = snap && !gridHidden;
  const canEdit =
    !isDisplay &&
    status === "connected" &&
    held !== null &&
    held.revision !== undefined &&
    held.sceneId === state.selectedSceneId;

  // Everything the handlers below need, read fresh when they run.
  const latest = useRef({
    grid,
    snap: snapping,
    tokens,
    drawings,
    scene,
    canEdit,
    tool,
    color,
    thickness,
    hideNew,
  });
  latest.current = {
    grid,
    snap: snapping,
    tokens,
    drawings,
    scene,
    canEdit,
    tool,
    color,
    thickness,
    hideNew,
  };
  const batcher = useRef<StepBatcher | null>(null);
  if (batcher.current === null) {
    batcher.current = createStepBatcher({
      onFlush: ({ tokenId, to }) => {
        latest.current.tokens.move(tokenId, to.x, to.y);
        setDraft(null);
      },
    });
  }

  // Leaving a section puts away what only makes sense there: a finger on the board must
  // not keep drawing, or picking a zone, with its panel out of sight.
  function openTab(next: BoardTab) {
    if (next !== "drawing") setTool("select");
    if (next !== "map") setPicking(false);
    setTab(next);
  }

  /**
   * A tap on the map. In a dungeon: open or close a door, spring a trap, uncover a room. On
   * a kingdom: choose the place under it.
   */
  function onTap(point: Point, scale: number) {
    const current = latest.current.scene;
    const held = current?.gmDungeon;
    if (current?.places) {
      const place = hitPlace(current.places, point, scale);
      if (!place) return;
      setPlaceId(place.id);
      openTab("places");
      return;
    }
    if (!current || !held || tab !== "dungeon") return;
    const { data, state } = held;
    const target = targetAt(data, point.x, point.y);
    if (!target) return;
    if (target.kind === "door") {
      actions.setDungeon(current.sceneId, {
        kind: "door",
        doorId: target.id,
        open: !state.open.includes(target.id),
      });
    } else if (target.kind === "trap") {
      actions.setDungeon(current.sceneId, {
        kind: "trap",
        trapId: target.id,
        revealed: !state.traps.includes(target.id),
      });
    } else {
      setAreaId(target.id);
      // A tap only ever uncovers: covering back is done on purpose, from the panel.
      if (!state.revealed.includes(target.id)) {
        actions.setDungeon(current.sceneId, {
          kind: "area",
          areaId: target.id,
          revealed: true,
        });
      }
    }
  }

  function choose(id: string | null) {
    batcher.current?.flush();
    if (id !== null) openTab("tokens");
    setSelectedId(id);
    if (id !== null) setSelectedDrawingId(null);
  }

  function chooseDrawing(id: string | null) {
    setSelectedDrawingId(id);
    if (id !== null) {
      openTab("drawing");
      batcher.current?.flush();
      setSelectedId(null);
    }
  }

  // A drawing that is gone cannot stay chosen.
  useEffect(() => {
    if (
      selectedDrawingId &&
      scene &&
      !scene.drawings.some((d) => d.id === selectedDrawingId)
    ) {
      setSelectedDrawingId(null);
    }
  }, [scene, selectedDrawingId]);

  // A token that is gone cannot stay chosen.
  useEffect(() => {
    if (
      selectedId &&
      scene &&
      !scene.tokens.some((tk) => tk.id === selectedId)
    ) {
      batcher.current?.cancel();
      setDraft(null);
      setSelectedId(null);
    }
  }, [scene, selectedId]);
  useEffect(() => () => batcher.current?.cancel(), []);

  // Other tabs and the table saw the token where the drag last put it: put it back there.
  function showBack(id: string, from: Point) {
    setTimeout(
      () => latest.current.tokens.drag(id, from.x, from.y),
      DRAG_SEND_MS + 10,
    );
  }

  const editing: TokenEditing | undefined = canEdit
    ? {
        onSelect: choose,
        onDragMove(id, at) {
          setDraft({ id, at });
          latest.current.tokens.drag(id, at.x, at.y);
        },
        onDragEnd(id, at, from) {
          const { grid: g, snap: on, tokens: act } = latest.current;
          const final = settlePosition(at, g, on);
          setDraft(null);
          if (final.x === from.x && final.y === from.y) {
            showBack(id, from);
            return;
          }
          act.move(id, final.x, final.y);
        },
        onDragCancel(id, from) {
          setDraft(null);
          showBack(id, from);
        },
      }
    : undefined;

  const drawingEditing: DrawingEditing | undefined = canEdit
    ? {
        tool,
        color,
        thickness,
        onShape(data) {
          const now = latest.current;
          now.drawings.add({
            data,
            color: now.color,
            thickness: now.thickness,
            hidden: now.hideNew,
          });
        },
        onErase: (id) => latest.current.drawings.remove(id),
        onSelect: chooseDrawing,
        onGifDrag: (id, data) => setGifDraft(data ? { id, data } : null),
        onGifMove(id, data) {
          setGifDraft(null);
          latest.current.drawings.update(id, { data });
        },
      }
    : undefined;

  // Ctrl+Z undoes the last action on tokens (select tool) or on drawings (any drawing tool
  // or the eraser), unless the cursor is in a text box.
  useEffect(() => {
    if (isDisplay) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey) return;
      if (event.key.toLowerCase() !== "z") return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
      ) {
        return;
      }
      event.preventDefault();
      batcher.current?.flush();
      if (latest.current.tool === "select") latest.current.tokens.undo();
      else latest.current.drawings.undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isDisplay]);

  function addGif(gif: Gif) {
    const view = controls.current?.visible();
    if (!view) return;
    drawings.add({
      data: { kind: "gif", gifId: gif.id, ...placeGif(view, gif) },
      color,
      thickness,
      hidden: hideNew,
    });
    // Ready to be dragged where it belongs.
    setTool("select");
  }

  if (audience === "gm" && !roomId) {
    return <p role="alert">{t("board.noRoom")}</p>;
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (isDisplay) return;
    const { grid: g, snap: on, scene: current, canEdit: ok } = latest.current;
    if (event.key === "Escape" && (selectedId || selectedDrawingId)) {
      choose(null);
      chooseDrawing(null);
      event.preventDefault();
      return;
    }
    const step = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }[event.key] as [-1 | 0 | 1, -1 | 0 | 1] | undefined;
    const chosen = current?.tokens.find((tk) => tk.id === selectedId);
    if (step && chosen && ok && !isPendingId(chosen.id)) {
      // Each press shows its step now; the server hears where the token ended up.
      const waiting = batcher.current?.pending();
      const from =
        waiting?.tokenId === chosen.id
          ? waiting.to
          : { x: chosen.x, y: chosen.y };
      const next = stepPosition(
        from,
        step[0],
        step[1],
        event.shiftKey ? BIG_STEP_CELLS : STEP_CELLS,
        g,
        on,
      );
      batcher.current?.step(chosen.id, from, next);
      setDraft({ id: chosen.id, at: next });
      event.preventDefault();
      return;
    }
    const pan = {
      ArrowLeft: [KEY_PAN, 0],
      ArrowRight: [-KEY_PAN, 0],
      ArrowUp: [0, KEY_PAN],
      ArrowDown: [0, -KEY_PAN],
    }[event.key] as [number, number] | undefined;
    if (pan) controls.current?.panBy(...pan);
    else if (event.key === "+" || event.key === "=")
      controls.current?.zoomBy(ZOOM_STEP);
    else if (event.key === "-") controls.current?.zoomBy(1 / ZOOM_STEP);
    else if (event.key === "0") controls.current?.fit();
    else return;
    event.preventDefault();
  }

  // The scenes made from places of the one on screen, and the one it hangs from.
  const linkedPlaceIds = new Set(
    state.scenes.flatMap((s) =>
      s.parentId === sceneShownId && s.placeId !== undefined ? [s.placeId] : [],
    ),
  );
  const parentId = state.scenes.find(
    (s) => s.id === state.selectedSceneId,
  )?.parentId;
  const parent = state.scenes.find((s) => s.id === parentId);

  const table = (
    <>
      <div
        className={
          isDisplay
            ? "absolute left-2 top-2 z-10"
            : "flex flex-wrap items-center gap-2"
        }
      >
        <ConnectionStatus status={status} quiet={isDisplay} />
        {!isDisplay && parent && (
          <Button
            type="button"
            variant="outline"
            onClick={() => actions.select(parent.id)}
          >
            <span aria-hidden="true">←&nbsp;</span>
            {text("places.back", { name: parent.name })}
          </Button>
        )}
        {!isDisplay && (
          <div
            role="group"
            aria-label={t("board.view.label")}
            className="flex flex-wrap gap-2"
          >
            <Button
              type="button"
              variant="outline"
              onClick={() => controls.current?.zoomBy(ZOOM_STEP)}
            >
              {t("board.view.zoomIn")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => controls.current?.zoomBy(1 / ZOOM_STEP)}
            >
              {t("board.view.zoomOut")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => controls.current?.fit()}
            >
              {t("board.view.fit")}
            </Button>
          </div>
        )}
      </div>
      {status === "denied" && <p role="alert">{t("board.deniedHelp")}</p>}
      <div
        ref={hostRef}
        // The canvas is a picture for the eyes; its content is described below.
        role="img"
        aria-label={t("board.canvasLabel", {
          tokens: scene?.tokens.length ?? 0,
          drawings: scene?.drawings.length ?? 0,
        })}
        tabIndex={isDisplay ? undefined : 0}
        onKeyDown={onKeyDown}
        data-testid="board-canvas"
        className={
          isDisplay
            ? "relative size-full overflow-hidden bg-slate-900"
            : "h-[60dvh] min-h-64 w-full overflow-hidden md:h-auto md:min-h-0 md:flex-1 rounded-md border border-border bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        }
      >
        {scene && box && zone && (
          // The canvas is exactly the zone, centred: what is left is the bars.
          <div
            data-testid="display-zone"
            data-zone={`${zone.x},${zone.y},${zone.width},${zone.height}`}
            data-box={`${box.x},${box.y},${box.width},${box.height}`}
            className="absolute"
            style={{
              left: box.x,
              top: box.y,
              width: box.width,
              height: box.height,
            }}
          >
            <BoardCanvas
              scene={scene}
              width={box.width}
              height={box.height}
              interactive={false}
              focus={zone}
              giphyKey={giphyKey}
            />
          </div>
        )}
        {scene && !(box && zone) && (
          <BoardCanvas
            ref={controls}
            scene={scene}
            width={size.width}
            height={size.height}
            interactive={!isDisplay}
            edit={editing}
            selectedId={selectedId}
            drawing={drawingEditing}
            selectedDrawingId={selectedDrawingId}
            zonePreview={zonePreview}
            zonePick={zonePick}
            onTap={canEdit ? onTap : undefined}
            selectedPlaceId={tab === "places" ? placeId : null}
            linkedPlaceIds={linkedPlaceIds}
            selectedAreaId={tab === "dungeon" ? areaId : null}
            giphyKey={giphyKey}
          />
        )}
      </div>
      {isDisplay && scene?.drawings.some((d) => d.data.kind === "gif") && (
        <div className="absolute bottom-2 left-2 flex">
          <PoweredByGiphy />
        </div>
      )}
      {!scene && (
        <p
          role="status"
          className={
            isDisplay
              ? "absolute inset-0 grid place-items-center text-white"
              : undefined
          }
        >
          {isDisplay ? t("board.waiting") : t("board.empty")}
        </p>
      )}
      {isDisplay && scene && scene.tokens.length > 0 && (
        <ul className="sr-only" aria-label={t("board.tokensList")}>
          {scene.tokens.map((token) => (
            <li key={token.id}>
              {token.hidden
                ? t("board.hiddenToken", { name: token.name })
                : token.name}
            </li>
          ))}
        </ul>
      )}
    </>
  );

  if (isDisplay) return <div className="relative size-full">{table}</div>;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 md:flex-row">
      {/* The board comes first on a narrow screen; from a tablet up the controls go left. */}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {table}
        <p className="text-xs text-muted-foreground">{t("board.view.help")}</p>
      </div>
      <BoardTabs
        tab={tab}
        onTab={openTab}
        dungeon={isDungeon}
        places={hasPlaces}
        panels={{
          scenes: (
            <>
              {!isDisplay && roomId && (
                <SceneList
                  roomId={roomId}
                  scenes={state.scenes}
                  selectedId={state.selectedSceneId}
                  shownId={state.shownSceneId}
                  selectedReady={
                    scene !== null &&
                    scene.sceneId === state.selectedSceneId &&
                    scene.revision !== undefined
                  }
                  actions={actions}
                  onGenerate={setRequest}
                />
              )}
            </>
          ),
          places:
            canEdit && scene?.places ? (
              <PlacesPanel
                sceneId={scene.sceneId}
                places={scene.places}
                scenes={state.scenes}
                selected={placeId}
                full={state.scenes.length >= BOARD_MAX_SCENES}
                onSelect={setPlaceId}
                onGenerate={setRequest}
                onOpen={actions.select}
              />
            ) : null,
          map: (
            <>
              {!isDisplay &&
                roomId &&
                (held &&
                held.sceneId === state.selectedSceneId &&
                held.revision !== undefined ? (
                  <MapPanel
                    key={held.sceneId}
                    roomId={roomId}
                    scene={held}
                    actions={actions}
                    answer={answer}
                    onPreview={setPreview}
                  />
                ) : state.scenes.length > 0 ? (
                  <p role="status">{t("board.map.notReady")}</p>
                ) : null)}
              {!isDisplay &&
                roomId &&
                held &&
                held.sceneId === state.selectedSceneId &&
                held.revision !== undefined && (
                  <ZonePanel
                    // Not the scene id alone: MapPanel next to it already uses that key.
                    key={`zone-${held.sceneId}`}
                    scene={held}
                    onTable={held.sceneId === state.shownSceneId}
                    actions={actions}
                    answer={answer}
                    picking={picking}
                    onPicking={setPicking}
                    picked={picked}
                    currentView={() => controls.current?.visible() ?? null}
                  />
                )}
            </>
          ),
          dungeon:
            canEdit && scene?.gmDungeon ? (
              <DungeonPanel
                dungeon={scene.gmDungeon}
                selected={areaId}
                onSelect={setAreaId}
                onChange={(change) => actions.setDungeon(scene.sceneId, change)}
              />
            ) : null,
          tokens: (
            <>
              {!isDisplay && roomId && canEdit && scene && (
                <TokenPanel
                  roomId={roomId}
                  tokens={scene.tokens}
                  gridSize={scene.gridSize}
                  selectedId={selectedId}
                  onSelect={choose}
                  actions={tokens}
                  canUndo={canUndo}
                  snap={snapping}
                  gridHidden={gridHidden}
                  onSnap={setSnap}
                  notice={
                    notice &&
                    notice.id !== dismissed &&
                    notice.subject === "tokens"
                      ? notice
                      : undefined
                  }
                  onDismissNotice={() => setDismissed(notice?.id)}
                  place={(tokenSize) =>
                    centeredPosition(
                      controls.current?.center() ?? { x: 0, y: 0 },
                      tokenSize,
                      grid,
                      snapping,
                    )
                  }
                  onListKeyDown={onKeyDown}
                />
              )}
            </>
          ),
          rolls: roomId ? <RollHistory roomId={roomId} isGm /> : null,
          // A sheet opens apart: the board stays as it was left.
          characters: roomId ? <RoomCharacters roomId={roomId} newTab /> : null,
          drawing: (
            <>
              {!isDisplay && roomId && canEdit && scene && (
                <>
                  {giphyKey && <GifPicker apiKey={giphyKey} onPick={addGif} />}
                  <DrawingPanel
                    drawings={scene.drawings}
                    tool={tool}
                    onTool={setTool}
                    color={color}
                    onColor={setColor}
                    thickness={thickness}
                    onThickness={setThickness}
                    hideNew={hideNew}
                    onHideNew={setHideNew}
                    selectedId={selectedDrawingId}
                    onSelect={chooseDrawing}
                    actions={drawings}
                    canUndo={canUndoDrawing}
                    notice={
                      notice &&
                      notice.id !== dismissed &&
                      notice.subject === "drawings"
                        ? notice
                        : undefined
                    }
                    onDismissNotice={() => setDismissed(notice?.id)}
                  />
                </>
              )}
            </>
          ),
        }}
      />
      {request && roomId && (
        <MapGeneration
          roomId={roomId}
          request={request}
          create={actions.create}
          onClose={() => setRequest(null)}
        />
      )}
    </div>
  );
}
