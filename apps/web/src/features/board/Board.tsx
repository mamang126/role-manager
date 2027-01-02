import {
  BOARD_MAX_SCENES,
  DUNGEON_CELL,
  type DrawingData,
  type DungeonChange,
} from "@role-manager/protocol";
import { PanelRight } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLayoutText } from "../../i18n/boardLayout";
import { useDrawingText } from "../../i18n/drawing";
import {
  type BoardViewControls,
  type DrawingEditing,
  type TokenEditing,
} from "./BoardCanvas";
import { combatantOfToken, gmMarks, type CombatMarks } from "../combat/marks";
import { useBoardCombat } from "../combat/useCombat";
import { AVOID_ATTRIBUTE } from "./AnchoredCard";
import { BoardStage } from "./BoardStage";
import { PLACE_CARD_ID, PlaceCard } from "./PlaceCard";
import { TOKEN_CARD_ID, TokenCard } from "./TokenCard";
import { BoardTopBar } from "./BoardTopBar";
import { ChildMaps } from "./ChildMaps";
import type { BoardAudience, BoardConnectionStatus } from "./connection";
import { ConnectionStatus } from "./ConnectionStatus";
import { DrawingBar } from "./DrawingBar";
import { DrawingPanel } from "./DrawingPanel";
import {
  DEFAULT_DRAWING_COLOR,
  DEFAULT_DRAWING_THICKNESS,
  type BoardTool,
} from "./drawingGeometry";
import { FogTray } from "./FogTray";
import { PoweredByGiphy } from "../gifs/GifPicker";
import type { Gif } from "../gifs/giphy";
import { floorBounds, targetAt } from "../mapgen/dungeon/view";
import { DungeonPanel } from "./DungeonPanel";
import { contextTab, ownTool, screenState, type ToolId } from "./layout";
import { MapGeneration } from "./MapGeneration";
import { hitPlace, type MapRequest } from "./mapPlaces";
import { PlacesPanel } from "./PlacesPanel";
import { useGiphyKey } from "../gifs/media";
import { placeGif } from "../gifs/size";
import { MapPanel } from "./MapPanel";
import { ZonePanel } from "./ZonePanel";
import { SidePanel, type SideTab } from "./SidePanel";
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
import { ToolRail } from "./ToolRail";
import { DRAG_SEND_MS, useBoardConnection } from "./useBoardConnection";
import { useElementSize } from "./useElementSize";
import { useMediaQuery, WIDE_QUERY } from "../../lib/useMediaQuery";
import { ViewControls } from "./ViewControls";
import { ZOOM_STEP, type GridDraft, type Point } from "./view";
import { useAssetImage } from "./useAssetImage";
import { effectiveZone, letterbox, type ZoneRect } from "./zone";

const KEY_PAN = 60;

/** Marks what a card next to a token must not cover. */
const AVOID = { [AVOID_ATTRIBUTE]: "" };

/**
 * A panel over the map: a card at the left of it from a tablet held flat up, a sheet over
 * the bar of tools (4.5 rem high) on a narrower screen.
 */
const TRAY =
  "absolute inset-x-0 bottom-[4.5rem] z-20 max-h-[65%] overflow-y-auto rounded-t-2xl border-t border-border bg-card p-3 shadow-2xl lg:inset-x-auto lg:bottom-auto lg:left-[5.5rem] lg:top-3 lg:max-h-[calc(100%-7.5rem)] lg:w-80 lg:rounded-2xl lg:border lg:shadow-xl";

interface BoardProps {
  audience: BoardAudience;
  /** Needed by the game master. A display gets its room from the server. */
  roomId?: string;
  /** Told every time the connection changes (the screen goes back to pairing if it is refused). */
  onStatus?: (status: BoardConnectionStatus) => void;
  /** A new roll of the room, for the screen to show. */
  onRoll?: (rollId: string) => void;
  /** The turn order changed, for the screen to ask for it again. */
  onCombat?: () => void;
  /** The screen's marks of the combat; the game master's board works out its own. */
  marks?: CombatMarks;
}

/**
 * The board, shared by the game master and the screen. It shows the scene the server sends
 * and nothing else: the display has nothing to touch, and what is hidden never arrives.
 */
export function Board({
  audience,
  roomId,
  onStatus,
  onRoll,
  onCombat,
  marks: screenMarks,
}: BoardProps) {
  const { t } = useTranslation();
  const dt = useDrawingText();
  const boardCombat = useBoardCombat(audience === "gm" ? roomId : undefined);
  const l = useLayoutText();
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
  } = useBoardConnection(
    audience,
    roomId,
    onRoll,
    audience === "gm" ? () => boardCombat.refresh() : onCombat,
  );
  useEffect(() => {
    onStatus?.(status);
  }, [status, onStatus]);
  const { combat, refresh: refreshCombat } = boardCombat;
  // Whatever changed while it was away.
  useEffect(() => {
    if (status === "connected") refreshCombat();
  }, [status, refreshCombat]);
  const [hostRef, size] = useElementSize<HTMLDivElement>();
  const controls = useRef<BoardViewControls>(null);
  const helpId = useId();
  const isDisplay = audience === "display";
  const wide = useMediaQuery(WIDE_QUERY);
  const { scene: held } = state;
  // The grid being adjusted is drawn at once, before it is saved (game master only).
  const [preview, setPreview] = useState<GridDraft | null>(null);
  // Token being chosen, and where it is drawn while a drag or key presses are in progress.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ id: string; at: Point } | null>(null);
  // The token whose card is open (R-4), and whether the pointer is dragging a token now.
  const [cardFor, setCardFor] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  // Where the keyboard focus goes back to when the card is closed.
  const opener = useRef<HTMLElement | null>(null);
  const wantsFocus = useRef<string | null>(null);
  const [snap, setSnap] = useState(true);
  // Drawing (F4-9): the tool, what the next drawing looks like, and the drawing chosen.
  const [drawTool, setDrawTool] = useState<BoardTool>("select");
  const [color, setColor] = useState<string>(DEFAULT_DRAWING_COLOR);
  const [thickness, setThickness] = useState<number>(DEFAULT_DRAWING_THICKNESS);
  const [hideNew, setHideNew] = useState(false);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(
    null,
  );
  const [dismissed, setDismissed] = useState<number>();
  // On a narrow screen the list of drawings is folded away, to leave the map in view.
  const [listOpen, setListOpen] = useState(false);
  const drawingListId = useId();
  // The tool of the rail, the panel on the right and the menu of scenes (R-3).
  const [tool, setTool] = useState<ToolId>("move");
  const [panelOpen, setPanelOpen] = useState(wide);
  const [sideTab, setSideTab] = useState<SideTab>("context");
  const [scenesOpen, setScenesOpen] = useState(false);
  // The room of a dungeon whose notes are open (game master).
  const [areaId, setAreaId] = useState<number | null>(null);
  // The row of the combat to open, asked for from the card of its token.
  const [focus, setFocus] = useState<{ id: string; n: number }>();
  const sceneShownId = shown?.sceneId;
  const isDungeon = Boolean(shown?.gmDungeon);
  // The place of a kingdom map that is chosen, and the map generator that is open.
  const [placeId, setPlaceId] = useState<number | null>(null);
  const [request, setRequest] = useState<MapRequest | null>(null);
  const hasPlaces = Boolean(shown?.places);
  const own = ownTool({ isDungeon, hasPlaces });
  useEffect(() => {
    setAreaId(null);
    setPlaceId(null);
    setCardFor(null);
  }, [sceneShownId]);
  // The fog and the places are tools of some maps only.
  useEffect(() => {
    if (!sceneShownId) return;
    setTool((now) =>
      (now === "fog" && !isDungeon) || (now === "places" && !hasPlaces)
        ? "move"
        : now,
    );
  }, [sceneShownId, isDungeon, hasPlaces]);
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
    drawTool,
    color,
    thickness,
    hideNew,
    tool,
    wide,
  });
  latest.current = {
    grid,
    snap: snapping,
    tokens,
    drawings,
    scene,
    canEdit,
    drawTool,
    color,
    thickness,
    hideNew,
    tool,
    wide,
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

  /**
   * Chooses a tool. Leaving one puts away what only makes sense there: a finger on the board
   * must not keep drawing, or picking a zone, with its controls out of sight. On a narrow
   * screen one sheet is open at a time, and «Mover» leaves none.
   */
  function activate(next: ToolId) {
    if (next !== "draw") {
      setDrawTool("select");
      setListOpen(false);
    }
    setPicking(false);
    setTool(next);
    if (next === "places" || (next === "fog" && latest.current.wide)) {
      setSideTab("context");
      setPanelOpen(true);
    } else if (!latest.current.wide) {
      setPanelOpen(false);
    }
  }
  const activateLatest = useRef(activate);
  activateLatest.current = activate;

  // Folding the device, or turning it, can leave a sheet of the panel over the tray of a tool.
  useEffect(() => {
    const now = latest.current.tool;
    if (!wide && now !== "move" && now !== "places") setPanelOpen(false);
  }, [wide]);

  // On a narrow screen the sheet of the places belongs to «Lugares», not to «Panel»: only
  // one button of the bar is ever marked.
  const placesUp = panelOpen && tool === "places" && sideTab === "context";
  const panelPressed = panelOpen && !placesUp;

  /** A button of the bar. On a narrow screen, pressing it again puts its sheet away. */
  function pressTool(next: ToolId) {
    const up =
      next === tool && next !== "move" && (next !== "places" || placesUp);
    activate(!wide && up ? "move" : next);
  }

  function closePanel() {
    setPanelOpen(false);
    if (!wide && tool === "places") setTool("move");
  }

  function togglePanel() {
    if (wide) return setPanelOpen(!panelOpen);
    if (panelPressed) return closePanel();
    // From the list of places, «Panel» goes to the other tab.
    if (placesUp) setSideTab("table");
    // The panel and the trays share the same place.
    activate("move");
    setPanelOpen(true);
  }

  // A rejected change is explained in its panel: bring that panel to the front.
  useEffect(() => {
    if (notice)
      activateLatest.current(notice.subject === "drawings" ? "draw" : "tokens");
  }, [notice]);

  /**
   * A tap on the map. In a dungeon with the fog tool: open or close a door, spring a trap,
   * uncover a room. On a kingdom: choose the place under it.
   */
  function onTap(point: Point, scale: number) {
    const current = latest.current.scene;
    const held = current?.gmDungeon;
    if (current?.places) {
      // Its card opens next to the marker; a tap on bare map puts it away.
      const place = hitPlace(current.places, point, scale);
      setPlaceId(place?.id ?? null);
      if (place) {
        setCardFor(null);
        setSelectedId(null);
      }
      return;
    }
    if (!current || !held || latest.current.tool !== "fog") return;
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
    setSelectedId(id);
    // Its card opens on a tap (or from the list), not on the press that may start a drag.
    setCardFor((open) => (id !== null && open === id ? open : null));
    if (id !== null) {
      setSelectedDrawingId(null);
      setPlaceId(null);
    }
  }

  /** The list of tokens: choose one (or let go of it) and open its card. */
  function pick(id: string | null) {
    choose(id);
    setCardFor(id);
  }

  /** Gives the keyboard focus to the card of the chosen token, opening it if need be. */
  function focusCard() {
    if (!selectedId) return;
    focusLater(TOKEN_CARD_ID);
    setCardFor(selectedId);
  }

  /** The card `id` takes the focus once it is on screen, and gives it back to this element. */
  function focusLater(id: string) {
    opener.current = document.activeElement as HTMLElement | null;
    const there = document.getElementById(id);
    if (there) {
      there.focus();
      return;
    }
    wantsFocus.current = id;
    // The render of this very event has happened by then: a card that was already there
    // does not take the focus at some later render.
    setTimeout(() => {
      wantsFocus.current = null;
    }, 0);
  }

  /** A place chosen from the list: its card opens by its marker and takes the focus. */
  function pickPlace(id: number) {
    focusLater(PLACE_CARD_ID);
    setPlaceId(id);
    setCardFor(null);
    // On a narrow screen the sheet would cover the card.
    if (!latest.current.wide) setPanelOpen(false);
  }

  /** Puts the card away and gives the focus back to where it came from. */
  function closeCard() {
    const back = opener.current;
    opener.current = null;
    setCardFor(null);
    setPlaceId(null);
    const target = back?.isConnected ? back : hostRef.current;
    target?.focus();
  }

  // The focus waits for the card to exist.
  useEffect(() => {
    if (!wantsFocus.current) return;
    const card = document.getElementById(wantsFocus.current);
    if (!card) return;
    wantsFocus.current = null;
    card.focus();
  });

  function chooseDrawing(id: string | null) {
    setSelectedDrawingId(id);
    if (id !== null) {
      if (latest.current.wide) activate("draw");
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
      setCardFor(null);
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
        onTap: setCardFor,
        onDragMove(id, at) {
          setDragging(true);
          setDraft({ id, at });
          latest.current.tokens.drag(id, at.x, at.y);
        },
        onDragEnd(id, at, from) {
          const { grid: g, snap: on, tokens: act } = latest.current;
          const final = settlePosition(at, g, on);
          setDragging(false);
          setDraft(null);
          if (final.x === from.x && final.y === from.y) {
            showBack(id, from);
            return;
          }
          act.move(id, final.x, final.y);
        },
        onDragCancel(id, from) {
          setDragging(false);
          setDraft(null);
          showBack(id, from);
        },
      }
    : undefined;

  const drawingEditing: DrawingEditing | undefined = canEdit
    ? {
        tool: drawTool,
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
      if (latest.current.drawTool === "select") latest.current.tokens.undo();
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
    setDrawTool("select");
  }

  if (audience === "gm" && !roomId) {
    return <p role="alert">{t("board.noRoom")}</p>;
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (isDisplay) return;
    const { grid: g, snap: on, scene: current, canEdit: ok } = latest.current;
    if (
      event.key === "Escape" &&
      (selectedId || selectedDrawingId || placeId)
    ) {
      choose(null);
      chooseDrawing(null);
      setPlaceId(null);
      event.preventDefault();
      return;
    }
    // Enter on the board with a token chosen goes to its card, next to it on the map.
    if (
      event.key === "Enter" &&
      selectedId &&
      event.target === event.currentTarget
    ) {
      focusCard();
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
  const selectedItem = state.scenes.find((s) => s.id === state.selectedSceneId);
  const parent = state.scenes.find((s) => s.id === selectedItem?.parentId);

  // The cards next to a token or a place (R-4): with the tools that move things, not with
  // the pen or the fog, which have their own trays over the same part of the map.
  const cardTools = tool === "move" || tool === "tokens";
  const cardToken =
    canEdit && cardTools && cardFor !== null && cardFor === selectedId
      ? scene?.tokens.find((tk) => tk.id === cardFor && !isPendingId(tk.id))
      : undefined;
  const cardPlace =
    canEdit && (cardTools || tool === "places") && placeId !== null
      ? scene?.places?.find((p) => p.id === placeId)
      : undefined;

  const canvas = {
    interactive: !isDisplay,
    edit: editing,
    selectedId,
    drawing: drawingEditing,
    selectedDrawingId,
    zonePreview,
    zonePick,
    onTap: canEdit ? onTap : undefined,
    selectedPlaceId: cardPlace ? placeId : null,
    linkedPlaceIds,
    selectedAreaId: tool === "fog" ? areaId : null,
    // The tools at the left (they are a bar below the map on a narrow screen) and the zoom.
    insets: { left: !isDisplay && wide ? 84 : 0, bottom: isDisplay ? 0 : 56 },
    marks: isDisplay ? screenMarks : gmMarks(combat, scene?.tokens ?? []),
    giphyKey,
  };

  if (isDisplay) {
    return (
      <div className="relative size-full">
        <div className="absolute left-2 top-2 z-10">
          <ConnectionStatus status={status} variant="display" />
        </div>
        {status === "denied" && <p role="alert">{t("board.deniedHelp")}</p>}
        <BoardStage
          isDisplay
          hostRef={hostRef}
          size={size}
          scene={scene}
          zone={zone}
          box={box}
          controls={controls}
          canvas={canvas}
          onKeyDown={onKeyDown}
        />
        {scene?.drawings.some((d) => d.data.kind === "gif") && (
          <div className="absolute bottom-2 left-2 flex">
            <PoweredByGiphy />
          </div>
        )}
        {!scene && (
          <p
            role="status"
            className="absolute inset-0 grid place-items-center text-white"
          >
            {t("board.waiting")}
          </p>
        )}
        {scene && scene.tokens.length > 0 && (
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
      </div>
    );
  }

  const cardCombatant = cardToken && combatantOfToken(combat, cardToken);

  /** Brings the row of a combatant to the front, in the panel. */
  function openRow(id: string) {
    setSideTab("combat");
    // The sheet of the panel would cover the card, and the other way round.
    if (!wide) {
      setCardFor(null);
      setTool("move");
    }
    setPanelOpen(true);
    setFocus((old) => ({ id, n: (old?.n ?? 0) + 1 }));
  }

  const selectedReady =
    scene !== null &&
    scene.sceneId === state.selectedSceneId &&
    scene.revision !== undefined;
  const heldReady =
    held !== null &&
    held.sceneId === state.selectedSceneId &&
    held.revision !== undefined;
  const fogChange = (change: DungeonChange) =>
    scene && actions.setDungeon(scene.sceneId, change);
  const context = contextTab({ isDungeon, hasPlaces });
  const mapPanel = heldReady ? (
    <MapPanel
      key={held.sceneId}
      roomId={roomId!}
      scene={held}
      actions={actions}
      answer={answer}
      onPreview={setPreview}
    />
  ) : state.scenes.length > 0 ? (
    <p role="status">{t("board.map.notReady")}</p>
  ) : null;
  // A dungeon and a kingdom have their own tab, but their map and grid are still here.
  const mapDetails = (
    <details className="rounded-xl border border-border">
      <summary className="min-h-11 cursor-pointer px-3 py-3 text-sm font-semibold">
        {l("side.mapDetails")}
      </summary>
      <div className="flex flex-col gap-3 p-3">{mapPanel}</div>
    </details>
  );
  const trayTool = (id: ToolId) => tool === id;
  const drawingNotice =
    notice && notice.id !== dismissed && notice.subject === "drawings"
      ? notice
      : undefined;
  // A rejected drawing is explained in the list: it unfolds by itself.
  const listShown = wide || listOpen || drawingNotice !== undefined;

  return (
    <div className="flex size-full min-h-0 flex-col">
      <BoardTopBar
        roomId={roomId!}
        status={status}
        parent={parent}
        onParent={actions.select}
        scenes={{
          scenes: state.scenes,
          selectedId: state.selectedSceneId,
          shownId: state.shownSceneId,
          selectedReady,
          held: held && {
            sceneId: held.sceneId,
            isDungeon: Boolean(held.gmDungeon),
            hasPlaces: Boolean(held.places),
            mapAssetId: held.mapAssetId,
          },
          actions,
          onGenerate: setRequest,
          open: scenesOpen,
          onOpenChange: setScenesOpen,
        }}
        screen={{
          state: screenState(state.shownSceneId, state.selectedSceneId),
          hasScene: Boolean(selectedItem),
          canShow: selectedReady,
          onShow: () => selectedItem && actions.show(selectedItem.id),
          onClear: () => actions.show(null),
          onClose: () => setPicking(false),
          picking,
          zone: heldReady ? (
            <ZonePanel
              // Not the scene id alone: MapPanel next to it already uses that key.
              key={`zone-${held.sceneId}`}
              scene={held}
              onTable={held.sceneId === state.shownSceneId}
              actions={actions}
              answer={answer}
              picking={picking}
              onPicking={(on) => {
                // A tray over the map would be in the way of the rectangle.
                if (on) {
                  setTool("move");
                  setDrawTool("select");
                }
                setPicking(on);
              }}
              picked={picked}
              currentView={() => controls.current?.visible() ?? null}
            />
          ) : null,
        }}
      />
      {status === "denied" && (
        <p role="alert" className="bg-card px-3 py-2 text-sm font-medium">
          {t("board.deniedHelp")}
        </p>
      )}
      <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="relative min-h-0 flex-1">
          <BoardStage
            isDisplay={false}
            hostRef={hostRef}
            size={size}
            scene={scene}
            zone={null}
            box={null}
            controls={controls}
            canvas={canvas}
            onKeyDown={onKeyDown}
            describedBy={helpId}
          />
          {/* Right after the canvas: Tab goes from the board to the card of its token. */}
          {cardToken && scene && (
            <TokenCard
              roomId={roomId!}
              token={cardToken}
              gridSize={scene.gridSize}
              actions={tokens}
              controls={controls}
              hidden={dragging}
              combatant={cardCombatant}
              prepared={
                cardToken.monsterId && !cardCombatant
                  ? { sceneId: scene.sceneId, starts: combat === null }
                  : undefined
              }
              onOpenCombat={openRow}
              onClose={closeCard}
              onDeselect={() => {
                pick(null);
                closeCard();
              }}
            />
          )}
          {cardPlace && scene && (
            <PlaceCard
              sceneId={scene.sceneId}
              place={cardPlace}
              scenes={state.scenes}
              full={state.scenes.length >= BOARD_MAX_SCENES}
              controls={controls}
              onGenerate={setRequest}
              onOpen={actions.select}
              onClose={closeCard}
            />
          )}
          {!scene && (
            <div className="absolute inset-0 grid place-items-center p-4">
              <div className="flex max-w-sm flex-col items-center gap-3 rounded-2xl border border-border bg-card p-5 text-center shadow-lg">
                <p role="status">{l("scenes.empty")}</p>
                {state.scenes.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setScenesOpen(true)}
                    className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {l("scenes.createFirst")}
                  </button>
                )}
              </div>
            </div>
          )}
          {scene && (
            <ViewControls
              helpId={helpId}
              undoLabel={tool === "draw" ? dt("undo") : l("view.undo")}
              canUndo={tool === "draw" ? canUndoDrawing : canUndo}
              onUndo={() => (tool === "draw" ? drawings.undo() : tokens.undo())}
              onZoomIn={() => controls.current?.zoomBy(ZOOM_STEP)}
              onZoomOut={() => controls.current?.zoomBy(1 / ZOOM_STEP)}
              onFit={() => controls.current?.fit()}
            />
          )}
          {!panelOpen && (
            <button
              type="button"
              aria-label={l("side.open")}
              title={l("side.open")}
              onClick={togglePanel}
              {...AVOID}
              className="absolute right-3 top-3 z-10 hidden size-11 place-items-center rounded-xl border border-border bg-card shadow-lg hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:grid"
            >
              <PanelRight aria-hidden="true" className="size-5" />
            </button>
          )}
        </div>
        <SidePanel
          roomId={roomId!}
          open={panelOpen}
          onClose={closePanel}
          tab={sideTab}
          onTab={setSideTab}
          context={context}
          combatScene={
            canEdit && scene
              ? {
                  id: scene.sceneId,
                  center: () => controls.current?.center() ?? { x: 0, y: 0 },
                  creatures: scene.tokens.flatMap((tk) =>
                    tk.monsterId
                      ? [
                          {
                            id: tk.id,
                            x: tk.x,
                            y: tk.y,
                            width: tk.width,
                            height: tk.height,
                            name: tk.name,
                            hidden: tk.hidden === true,
                            monsterId: tk.monsterId,
                          },
                        ]
                      : [],
                  ),
                  dungeon: scene.gmDungeon,
                  setHidden(ids, hidden) {
                    for (const id of ids) tokens.update(id, { hidden });
                  },
                }
              : undefined
          }
          combatFocus={focus}
        >
          {context === "dungeon" && canEdit && scene?.gmDungeon && (
            <DungeonPanel
              dungeon={scene.gmDungeon}
              selected={areaId}
              onSelect={setAreaId}
              onChange={fogChange}
            />
          )}
          {context === "places" && canEdit && scene?.places && (
            <PlacesPanel
              sceneId={scene.sceneId}
              places={scene.places}
              scenes={state.scenes}
              selected={placeId}
              onSelect={pickPlace}
            />
          )}
          {context === "map" ? mapPanel : mapDetails}
          {context === "map" && selectedItem && (
            <ChildMaps
              scene={selectedItem}
              scenes={state.scenes}
              onOpen={actions.select}
              onGenerate={setRequest}
            />
          )}
        </SidePanel>
        <ToolRail
          tool={!wide && panelPressed ? null : tool}
          onTool={pressTool}
          own={own}
          panelOpen={panelPressed}
          onPanel={togglePanel}
        />
        <div hidden={!trayTool("tokens")} className={TRAY} {...AVOID}>
          {canEdit && scene && (
            <TokenPanel
              roomId={roomId!}
              tokens={scene.tokens}
              gridSize={scene.gridSize}
              selectedId={selectedId}
              onSelect={pick}
              group={hasPlaces}
              onFocusCard={focusCard}
              actions={tokens}
              snap={snapping}
              gridHidden={gridHidden}
              onSnap={setSnap}
              notice={
                notice && notice.id !== dismissed && notice.subject === "tokens"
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
        </div>
        <div
          hidden={!trayTool("draw")}
          // At the top: on a narrow screen the bottom of the map is for undo and zoom.
          className="pointer-events-none absolute inset-x-0 top-0 z-20 flex max-h-[calc(100%-8.5rem)] flex-col gap-2 p-1 lg:inset-x-auto lg:left-[5.5rem] lg:right-auto lg:top-3 lg:max-h-[calc(100%-7.5rem)] lg:w-[calc(100%-26rem)] lg:overflow-y-auto lg:p-0 xl:w-[calc(100%-30rem)]"
        >
          {canEdit && scene && (
            <>
              <DrawingBar
                tool={drawTool}
                onTool={(next) => {
                  setDrawTool(next);
                  setListOpen(false);
                }}
                color={color}
                onColor={setColor}
                thickness={thickness}
                onThickness={setThickness}
                hideNew={hideNew}
                onHideNew={setHideNew}
                giphyKey={giphyKey}
                onGif={addGif}
                list={
                  wide
                    ? undefined
                    : {
                        id: drawingListId,
                        open: listShown,
                        count: scene.drawings.length,
                        chosen: selectedDrawingId !== null,
                        onToggle: () => {
                          setListOpen(!listShown);
                          setDismissed(notice?.id);
                        },
                      }
                }
              />
              <div
                id={drawingListId}
                hidden={!listShown}
                className="pointer-events-auto min-h-0 w-full overflow-y-auto rounded-2xl border border-border bg-card p-3 shadow-xl lg:w-80 lg:shrink-0 lg:overflow-visible"
              >
                <DrawingPanel
                  drawings={scene.drawings}
                  selectedId={selectedDrawingId}
                  onSelect={chooseDrawing}
                  actions={drawings}
                  notice={drawingNotice}
                  onDismissNotice={() => setDismissed(notice?.id)}
                />
              </div>
            </>
          )}
        </div>
        {own === "fog" && (
          <div hidden={!trayTool("fog")} className={TRAY} {...AVOID}>
            {canEdit && scene?.gmDungeon && <FogTray onChange={fogChange} />}
          </div>
        )}
      </div>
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
