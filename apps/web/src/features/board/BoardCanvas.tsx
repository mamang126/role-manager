import type { CellRect, DrawingData } from "@role-manager/protocol";
import type Konva from "konva";
import {
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  type Ref,
} from "react";
import {
  Arrow,
  Circle,
  Group,
  Image,
  Layer,
  Line,
  Rect,
  Shape,
  Stage,
  Text,
} from "react-konva";
import { GifLayer } from "../gifs/GifLayer";
import { dungeonCanvas } from "../mapgen/dungeon/render";
import { gmDrawing, publicDrawing } from "../mapgen/dungeon/view";
import type { BoardDrawing, BoardScene, BoardToken } from "./boardState";
import { PLACE_RADIUS } from "./mapPlaces";
import {
  HIT_SCREEN_PIXELS,
  MAX_RAW_POINTS,
  MIN_SHAPE_SCREEN_PIXELS,
  hitDrawing,
  arrowBarbs,
  arrowHeadSize,
  isShapeTool,
  previewShape,
  shapeFromDrag,
  simplifyStroke,
  type BoardTool,
  type ShapeTool,
} from "./drawingGeometry";
import { LABEL_LINE_HEIGHT, hitToken, labelFontSize } from "./tokenGeometry";
import type { CombatMarks } from "../combat/marks";
import { rectFromCorners, zoneView, type ZoneRect } from "./zone";
import { isPendingId } from "./tokenOutbox";
import { useAssetImage } from "./useAssetImage";
import {
  MIN_GRID_PIXELS,
  contentBounds,
  fitView,
  gridLines,
  pinchView,
  visibleBounds,
  zoomAround,
  type Insets,
  type Point,
  type View,
} from "./view";

/** What the page can ask of the view (buttons and keys). */
export interface BoardViewControls {
  zoomBy(factor: number): void;
  panBy(dx: number, dy: number): void;
  fit(): void;
  /** The point of the map at the middle of what is on screen, in map units. */
  center(): Point;
  /** The rectangle of the board that is on screen, in whole map units. */
  visible(): ZoneRect | null;
  /** A rectangle of the map, in pixels from the corner of the canvas. */
  toScreen(rect: ZoneRect): ZoneRect | null;
  /** Calls back after every change of the view (pan, zoom, fit); returns how to stop. */
  subscribe(listener: () => void): () => void;
}

/**
 * What the game master can do to a token with the pointer (F4-8). Absent for a display, and
 * while the scene is not ready to be edited.
 */
export interface TokenEditing {
  onSelect(tokenId: string | null): void;
  /** A press and release on a token that did not move it. */
  onTap(tokenId: string): void;
  /** The token follows the pointer: `position` is its top-left corner, not yet saved. */
  onDragMove(tokenId: string, position: Point): void;
  /** Let go after moving it. `from` is where it started. */
  onDragEnd(tokenId: string, position: Point, from: Point): void;
  /** A second finger, Escape or a cancelled touch: the token goes back. */
  onDragCancel(tokenId: string, from: Point): void;
}

type GifData = Extract<DrawingData, { kind: "gif" }>;

/**
 * What the game master can do to the drawings with the pointer (F4-9). Absent for a display,
 * and while the scene is not ready to be edited. With the `select` tool the pointer moves
 * tokens (and chooses a drawing it touches); with any other it draws or erases.
 */
export interface DrawingEditing {
  tool: BoardTool;
  color: string;
  thickness: number;
  /** A finished shape, already simplified, in map units. */
  onShape(data: DrawingData): void;
  /** The eraser is over this drawing. */
  onErase(drawingId: string): void;
  /** A touch with the select tool landed on this drawing, or on nothing (`null`). */
  onSelect(drawingId: string | null): void;
  /** A GIF follows the pointer, not yet saved; `null` puts it back. */
  onGifDrag(drawingId: string, data: GifData | null): void;
  /** Let go after moving it. */
  onGifMove(drawingId: string, data: GifData): void;
}

/**
 * Choosing the zone of the screen with the pointer (F4-12). While it is set, one press and
 * drag on the board draws a rectangle instead of moving tokens or drawing; the view still
 * moves with the wheel and with two fingers.
 */
export interface ZonePicking {
  /** The rectangle so far, in whole map units, while dragging. */
  onRect(rect: ZoneRect): void;
  /** The pointer was let go: this is the zone chosen. */
  onPick(rect: ZoneRect): void;
  /** The pointer was let go (or the drag was given up): the mode ends. */
  onDone(): void;
}

/** The drawing being made, painted by hand on its own layer: nothing here goes through React. */
interface Preview {
  /** A freehand stroke: every point so far. */
  points?: Point[];
  /** A line, rectangle or circle. */
  data?: DrawingData;
  color: string;
  thickness: number;
}

/** A press that moves less than this many screen pixels is a click, not a drag. */
const DRAG_THRESHOLD = 4;

interface BoardCanvasProps {
  scene: BoardScene;
  width: number;
  height: number;
  /** The game master moves the view; a display shows what it is given. */
  interactive: boolean;
  /** Token selection and dragging; leave out for a display. */
  edit?: TokenEditing | undefined;
  selectedId?: string | null | undefined;
  /** Drawing tools; leave out for a display. */
  drawing?: DrawingEditing | undefined;
  selectedDrawingId?: string | null | undefined;
  /**
   * A display shows exactly this part of the map, edge to edge in its canvas, instead of
   * fitting the whole map. The caller gives the canvas the zone's proportions.
   */
  focus?: ZoneRect | null | undefined;
  /** The zone being chosen, marked on the board of the game master. */
  zonePreview?: ZoneRect | null | undefined;
  zonePick?: ZonePicking | undefined;
  /**
   * A click or a touch on bare map that did not move, in map units, and the scale of the
   * view (game master).
   */
  onTap?: ((point: Point, scale: number) => void) | undefined;
  /** The places of a kingdom map to mark: the chosen one, and which already have a map. */
  selectedPlaceId?: number | null | undefined;
  linkedPlaceIds?: ReadonlySet<number> | undefined;
  /** The room of a dungeon the game master has chosen. */
  selectedAreaId?: number | null | undefined;
  /** Key of GIPHY; without it the GIFs of the scene show as empty boxes. */
  /** What floats over the map: fitting it leaves this free. */
  insets?: Insets;
  /** Whose turn it is and who has fallen, if there is a combat. */
  marks?: CombatMarks | undefined;
  giphyKey?: string | null | undefined;
  ref?: Ref<BoardViewControls>;
}

// Everything on the canvas is in map units; the stage's transform is the view.
// Layers, from the bottom: map and grid, drawings, tokens. None listens: the DOM handlers
// below do the gestures, and they find the token under the pointer with `hitToken` (a
// rectangle test), so there is no hit canvas to redraw however many tokens there are.

const GRID_DARK = "rgba(15, 23, 42, 0.45)";
const GRID_LIGHT = "rgba(255, 255, 255, 0.45)";

const cellsIn = (rects: readonly CellRect[]) =>
  rects.reduce((sum, [, , w, h]) => sum + w * h, 0);

function readView(stage: Konva.Stage): View {
  return { x: stage.x(), y: stage.y(), scale: stage.scaleX() };
}

function writeView(stage: Konva.Stage, view: View) {
  stage.scale({ x: view.scale, y: view.scale });
  stage.position({ x: view.x, y: view.y });
  // What is drawn, in numbers, for tests and tools.
  stage.container().dataset.view = `${view.scale},${view.x},${view.y}`;
  stage.batchDraw();
  // Whatever floats over the map (the card of a token) follows it; nothing here is React state.
  stage.container().dispatchEvent(new Event(VIEW_EVENT, { bubbles: true }));
}

/** Fired on the canvas every time the view changes. */
const VIEW_EVENT = "boardview";

/**
 * The mark of whose turn it is. It goes over every token: the ones standing next to it would
 * cover it otherwise.
 */
function TurnRing({ token }: { token: BoardToken }) {
  const width = Math.max(6, Math.min(token.width, token.height) * 0.12);
  const common = {
    x: token.x - width / 2,
    y: token.y - width / 2,
    width: token.width + width,
    height: token.height + width,
    cornerRadius: Math.min(token.width, token.height) * 0.18,
    perfectDrawEnabled: false,
    shadowForStrokeEnabled: false,
  };
  return (
    <>
      {/* Dark under it, so that it shows on a light map as well. */}
      <Rect {...common} stroke="#0b1210" strokeWidth={width * 1.6} />
      <Rect {...common} stroke="#22d3ee" strokeWidth={width} />
    </>
  );
}

const TokenNode = memo(function TokenNode({
  token,
  selected,
  down,
}: {
  token: BoardToken;
  selected: boolean;
  /** It has no hit points left. */
  down: boolean;
}) {
  const image = useAssetImage(token.assetId);
  const hidden = token.hidden === true;
  const fontSize = labelFontSize(token.name, token.width, token.height);
  return (
    <Group
      x={token.x}
      y={token.y}
      opacity={hidden ? 0.55 : isPendingId(token.id) ? 0.7 : down ? 0.45 : 1}
    >
      {selected && (
        <Rect
          x={-6}
          y={-6}
          width={token.width + 12}
          height={token.height + 12}
          cornerRadius={Math.min(token.width, token.height) * 0.18}
          stroke="#facc15"
          strokeWidth={Math.max(3, token.width * 0.06)}
          perfectDrawEnabled={false}
          shadowForStrokeEnabled={false}
        />
      )}
      <Rect
        width={token.width}
        height={token.height}
        cornerRadius={Math.min(token.width, token.height) * 0.12}
        fill={token.color}
        stroke="#ffffff"
        strokeWidth={Math.max(2, token.width * 0.04)}
        // Hidden tokens (game master only) are dashed, not just paler.
        dash={hidden ? [10, 6] : undefined}
        perfectDrawEnabled={false}
        shadowForStrokeEnabled={false}
      />
      {image && (
        <Image
          image={image}
          width={token.width}
          height={token.height}
          perfectDrawEnabled={false}
        />
      )}
      {!image && (
        <Text
          width={token.width}
          height={token.height}
          text={token.name}
          align="center"
          verticalAlign="middle"
          wrap="word"
          padding={token.width * 0.05}
          lineHeight={LABEL_LINE_HEIGHT}
          ellipsis
          fontSize={fontSize}
          fontStyle="bold"
          fill="#ffffff"
          stroke="#000000"
          strokeWidth={fontSize * 0.1}
          fillAfterStrokeEnabled
          perfectDrawEnabled={false}
        />
      )}
      {down && (
        // Crossed out, not only faded: colour and light are not enough on a television.
        <Line
          points={[0, 0, token.width, token.height]}
          stroke="#ffffff"
          strokeWidth={Math.max(4, token.width * 0.08)}
          lineCap="round"
          perfectDrawEnabled={false}
          shadowForStrokeEnabled={false}
        />
      )}
    </Group>
  );
});

const DrawingNode = memo(function DrawingNode({
  drawing,
}: {
  drawing: BoardDrawing;
}) {
  const common = {
    stroke: drawing.color,
    strokeWidth: drawing.thickness,
    opacity: drawing.hidden ? 0.5 : 1,
    dash: drawing.hidden
      ? [drawing.thickness * 3, drawing.thickness * 2]
      : undefined,
    lineCap: "round",
    lineJoin: "round",
    perfectDrawEnabled: false,
    shadowForStrokeEnabled: false,
    hitStrokeWidth: 0,
  } as const;
  const { data } = drawing;
  switch (data.kind) {
    case "stroke":
      return <Line {...common} points={data.points.flat()} />;
    case "line":
      return <Line {...common} points={[...data.from, ...data.to]} />;
    case "arrow": {
      const size = arrowHeadSize(
        { x: data.from[0], y: data.from[1] },
        { x: data.to[0], y: data.to[1] },
        drawing.thickness,
      );
      return (
        <Arrow
          {...common}
          fill={drawing.color}
          points={[...data.from, ...data.to]}
          pointerLength={size}
          pointerWidth={size}
        />
      );
    }
    case "rectangle":
      return (
        <Rect
          {...common}
          x={data.x}
          y={data.y}
          width={data.width}
          height={data.height}
        />
      );
    case "circle":
      return <Circle {...common} x={data.x} y={data.y} radius={data.radius} />;
    // The picture is on the layer of GIFs; this is only its outline, for the chosen one.
    case "gif":
      return (
        <Rect
          {...common}
          x={data.x}
          y={data.y}
          width={data.width}
          height={data.height}
        />
      );
  }
});

function isTypingTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(target.tagName))
  );
}

export function BoardCanvas({
  scene,
  width,
  height,
  interactive,
  edit,
  selectedId,
  drawing,
  selectedDrawingId,
  focus,
  zonePreview,
  zonePick,
  onTap,
  selectedAreaId,
  selectedPlaceId,
  linkedPlaceIds,
  insets,
  marks,
  giphyKey,
  ref,
}: BoardCanvasProps) {
  const stageRef = useRef<Konva.Stage>(null);
  const previewLayerRef = useRef<Konva.Layer>(null);
  const previewRef = useRef<Preview | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const mapImage = useAssetImage(scene.mapAssetId);
  const { gridSize, gridOffsetX, gridOffsetY, gridVisible } = scene;
  // A generated dungeon takes the place of the map image, its grid drawn into it.
  const { gmDungeon, dungeon } = scene;
  const plan = useMemo(
    () =>
      gmDungeon
        ? gmDrawing(gmDungeon, selectedAreaId)
        : dungeon
          ? publicDrawing(dungeon)
          : null,
    [gmDungeon, dungeon, selectedAreaId],
  );
  const planImage = useMemo(
    () => (plan ? dungeonCanvas(plan, { grid: gridVisible }) : null),
    [plan, gridVisible],
  );

  // The grid is one shape that draws only the lines the view shows, so it costs the same
  // at any zoom and on a map of any size.
  const drawGrid = useCallback(
    (ctx: Konva.Context, shape: Konva.Shape) => {
      const stage = shape.getStage();
      if (!stage || !gridVisible || planImage) return;
      const scale = stage.scaleX();
      if (gridSize * scale < MIN_GRID_PIXELS) return;
      const area = visibleBounds(readView(stage), {
        width: stage.width(),
        height: stage.height(),
      });
      const xs = gridLines(area.x, area.x + area.width, gridSize, gridOffsetX);
      const ys = gridLines(area.y, area.y + area.height, gridSize, gridOffsetY);
      for (const [color, line] of [
        [GRID_DARK, 2 / scale],
        [GRID_LIGHT, 1 / scale],
      ] as const) {
        ctx.beginPath();
        for (const x of xs) {
          ctx.moveTo(x, area.y);
          ctx.lineTo(x, area.y + area.height);
        }
        for (const y of ys) {
          ctx.moveTo(area.x, y);
          ctx.lineTo(area.x + area.width, y);
        }
        ctx.setAttr("strokeStyle", color);
        ctx.setAttr("lineWidth", line);
        ctx.stroke();
      }
    },
    [gridSize, gridOffsetX, gridOffsetY, gridVisible, planImage],
  );

  function fit() {
    const stage = stageRef.current;
    if (!stage || width === 0 || height === 0) return;
    if (focus) {
      writeView(stage, zoneView(focus, { width, height }));
      return;
    }
    const bounds = planImage
      ? { x: 0, y: 0, width: planImage.width, height: planImage.height }
      : mapImage
        ? {
            x: 0,
            y: 0,
            width: mapImage.naturalWidth,
            height: mapImage.naturalHeight,
          }
        : contentBounds(scene);
    writeView(stage, fitView(bounds, { width, height }, undefined, insets));
  }

  // The zone being chosen: the rest of what is on screen is dimmed and the edge is dashed.
  const drawZone = useCallback(
    (ctx: Konva.Context, shape: Konva.Shape) => {
      const stage = shape.getStage();
      if (!stage || !zonePreview) return;
      const scale = stage.scaleX();
      const area = visibleBounds(readView(stage), {
        width: stage.width(),
        height: stage.height(),
      });
      const { x, y, width: w, height: h } = zonePreview;
      ctx.beginPath();
      ctx.rect(area.x, area.y, area.width, area.height);
      ctx.rect(x, y, w, h);
      ctx.setAttr("fillStyle", "rgba(15, 23, 42, 0.5)");
      ctx.fill("evenodd");
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.setAttr("strokeStyle", "#facc15");
      ctx.setAttr("lineWidth", 4 / scale);
      ctx.setLineDash([14 / scale, 8 / scale]);
      ctx.stroke();
      ctx.setLineDash([]);
    },
    [zonePreview],
  );

  const drawPreview = useCallback((ctx: Konva.Context) => {
    const preview = previewRef.current;
    if (!preview) return;
    ctx.beginPath();
    const { points, data } = preview;
    if (points) {
      points.forEach((p, i) =>
        i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y),
      );
    } else if (data) {
      switch (data.kind) {
        case "line":
          ctx.moveTo(data.from[0], data.from[1]);
          ctx.lineTo(data.to[0], data.to[1]);
          break;
        case "arrow": {
          const to = { x: data.to[0], y: data.to[1] };
          const [left, right] = arrowBarbs(
            { x: data.from[0], y: data.from[1] },
            to,
            preview.thickness,
          );
          ctx.moveTo(data.from[0], data.from[1]);
          ctx.lineTo(to.x, to.y);
          ctx.moveTo(left.x, left.y);
          ctx.lineTo(to.x, to.y);
          ctx.lineTo(right.x, right.y);
          break;
        }
        case "rectangle":
          ctx.rect(data.x, data.y, data.width, data.height);
          break;
        case "circle":
          ctx.moveTo(data.x + data.radius, data.y);
          ctx.arc(data.x, data.y, data.radius, 0, Math.PI * 2);
          break;
      }
    }
    ctx.setAttr("strokeStyle", preview.color);
    ctx.setAttr("lineWidth", preview.thickness);
    ctx.setAttr("lineCap", "round");
    ctx.setAttr("lineJoin", "round");
    ctx.stroke();
  }, []);

  const fitRef = useRef(fit);
  fitRef.current = fit;
  // What the gesture handlers (installed once) need to read fresh.
  const latest = useRef({ scene, edit, drawing, zonePick, onTap });
  latest.current = { scene, edit, drawing, zonePick, onTap };
  const ready = width > 0 && height > 0;
  // A yellow band under the chosen drawing, so it can be told from the rest.
  const chosen = selectedDrawingId
    ? scene.drawings.find((d) => d.id === selectedDrawingId)
    : undefined;
  const halo = useMemo<BoardDrawing | null>(
    () =>
      chosen
        ? {
            ...chosen,
            id: "halo",
            color: "#facc15",
            // A picture gets a frame in proportion to it, or the frame would cover it.
            thickness:
              chosen.data.kind === "gif"
                ? Math.min(chosen.data.width, chosen.data.height) * 0.06
                : chosen.thickness + 14,
            hidden: false,
          }
        : null,
    [chosen],
  );
  // Fit again only for another scene, another map, or (a display) another screen size.
  const focusKey = focus
    ? `${focus.x},${focus.y},${focus.width},${focus.height}`
    : "";
  const planSize = planImage ? `${planImage.width}x${planImage.height}` : "";
  const fitKey = `${scene.sceneId}|${mapImage?.src ?? planSize}|${focusKey}|${interactive ? "" : `${width}x${height}`}`;
  useEffect(() => {
    fitRef.current();
  }, [fitKey, ready]);

  useImperativeHandle(
    ref,
    () => ({
      zoomBy(factor) {
        const stage = stageRef.current;
        if (!stage) return;
        const view = readView(stage);
        writeView(
          stage,
          zoomAround(
            view,
            { x: stage.width() / 2, y: stage.height() / 2 },
            view.scale * factor,
          ),
        );
      },
      panBy(dx, dy) {
        const stage = stageRef.current;
        if (!stage) return;
        const view = readView(stage);
        writeView(stage, { ...view, x: view.x + dx, y: view.y + dy });
      },
      fit: () => fitRef.current(),
      center() {
        const stage = stageRef.current;
        if (!stage) return { x: 0, y: 0 };
        const view = readView(stage);
        return {
          x: (stage.width() / 2 - view.x) / view.scale,
          y: (stage.height() / 2 - view.y) / view.scale,
        };
      },
      visible() {
        const stage = stageRef.current;
        if (!stage) return null;
        const area = visibleBounds(readView(stage), {
          width: stage.width(),
          height: stage.height(),
        });
        return rectFromCorners(area, {
          x: area.x + area.width,
          y: area.y + area.height,
        });
      },
      toScreen(rect) {
        const stage = stageRef.current;
        if (!stage) return null;
        const view = readView(stage);
        return {
          x: rect.x * view.scale + view.x,
          y: rect.y * view.scale + view.y,
          width: rect.width * view.scale,
          height: rect.height * view.scale,
        };
      },
      subscribe(listener) {
        const host = hostRef.current;
        if (!host) return () => {};
        host.addEventListener(VIEW_EVENT, listener);
        return () => host.removeEventListener(VIEW_EVENT, listener);
      },
    }),
    [],
  );

  // Gestures, as DOM listeners: mouse (wheel; middle button or space and drag) and two
  // fingers. One finger on a token drags it; one finger on the map does nothing; a second
  // finger turns whatever was happening into a pinch.
  useEffect(() => {
    const host = hostRef.current;
    if (!interactive || !host) return;
    const stageOf = () => stageRef.current;
    const local = (event: { clientX: number; clientY: number }): Point => {
      const rect = host.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const touches = new Map<number, Point>();
    let pair: [Point, Point] | null = null;
    let pan: { id: number; last: Point } | null = null;
    let space = false;
    /** A token being dragged with the mouse or one finger. */
    let drag: {
      pointerId: number;
      id: string;
      /** Pointer position minus the token's corner, in map units. */
      grab: Point;
      from: Point;
      start: Point;
      last: Point;
      moved: boolean;
    } | null = null;
    /** A press on bare map that may turn out to be a tap. */
    let tap: { pointerId: number; start: Point } | null = null;

    const mapPoint = (stage: Konva.Stage, p: Point): Point => {
      const view = readView(stage);
      return { x: (p.x - view.x) / view.scale, y: (p.y - view.y) / view.scale };
    };

    /** Starts dragging the token under the pointer, or clears the selection on bare map. */
    const pressOnToken = (
      stage: Konva.Stage,
      event: PointerEvent,
      clear: boolean,
    ) => {
      const { scene: held, edit: editing } = latest.current;
      if (!editing) return;
      const where = local(event);
      const point = mapPoint(stage, where);
      const hit = hitToken(
        held.tokens.filter((t) => !isPendingId(t.id)),
        point,
      );
      if (!hit) {
        const drawings = latest.current.drawing;
        const touched = drawings
          ? hitDrawing(
              held.drawings,
              point,
              HIT_SCREEN_PIXELS / readView(stage).scale,
              { interior: false, skip: (d) => isPendingId(d.id) },
            )
          : undefined;
        if (touched) {
          drawings?.onSelect(touched.id);
          if (touched.data.kind === "gif") {
            gifDrag = {
              pointerId: event.pointerId,
              id: touched.id,
              data: touched.data,
              start: point,
              startScreen: where,
              moved: false,
            };
            host.setPointerCapture(event.pointerId);
          }
          return;
        }
        if (clear) {
          editing.onSelect(null);
          drawings?.onSelect(null);
        }
        if (latest.current.onTap)
          tap = { pointerId: event.pointerId, start: where };
        return;
      }
      editing.onSelect(hit.id);
      drag = {
        pointerId: event.pointerId,
        id: hit.id,
        grab: { x: point.x - hit.x, y: point.y - hit.y },
        from: { x: hit.x, y: hit.y },
        start: where,
        last: { x: hit.x, y: hit.y },
        moved: false,
      };
      host.setPointerCapture(event.pointerId);
    };

    const cancelDrag = () => {
      if (!drag) return;
      const current = drag;
      drag = null;
      if (current.moved)
        latest.current.edit?.onDragCancel(current.id, current.from);
    };

    /** A GIF being moved with the select tool. */
    let gifDrag: {
      pointerId: number;
      id: string;
      data: GifData;
      start: Point;
      startScreen: Point;
      moved: boolean;
    } | null = null;
    const movedGif = (held: NonNullable<typeof gifDrag>, to: Point) => ({
      ...held.data,
      x: Math.round(held.data.x + to.x - held.start.x),
      y: Math.round(held.data.y + to.y - held.start.y),
    });
    const cancelGif = () => {
      if (gifDrag?.moved) latest.current.drawing?.onGifDrag(gifDrag.id, null);
      gifDrag = null;
    };

    /** A shape being drawn with the mouse, a pen or one finger. */
    let shaping: {
      pointerId: number;
      tool: ShapeTool;
      start: Point;
      startScreen: Point;
      points: Point[];
      moved: boolean;
    } | null = null;
    /** A zone for the screen being drawn with the pointer. */
    let zoning: {
      pointerId: number;
      start: Point;
      startScreen: Point;
      moved: boolean;
    } | null = null;
    const cancelZone = () => {
      zoning = null;
    };
    /** The eraser being passed over the board; `done` is what it already asked to erase. */
    let erasing: { pointerId: number; done: Set<string> } | null = null;

    const paintPreview = () => previewLayerRef.current?.batchDraw();
    const cancelShape = () => {
      if (!shaping) return;
      shaping = null;
      previewRef.current = null;
      paintPreview();
    };

    const eraseAt = (stage: Konva.Stage, point: Point, interior: boolean) => {
      const { scene: held, drawing: tools } = latest.current;
      if (!tools || !erasing) return;
      const done = erasing.done;
      const hit = hitDrawing(
        held.drawings,
        point,
        HIT_SCREEN_PIXELS / readView(stage).scale,
        { interior, skip: (d) => isPendingId(d.id) || done.has(d.id) },
      );
      if (!hit) return;
      done.add(hit.id);
      tools.onErase(hit.id);
    };

    /** The press of a drawing tool: the eraser acts at once, a shape starts to grow. */
    const pressDraw = (stage: Konva.Stage, event: PointerEvent) => {
      const tools = latest.current.drawing;
      if (!tools) return;
      const where = local(event);
      const point = mapPoint(stage, where);
      if (tools.tool === "eraser") {
        erasing = { pointerId: event.pointerId, done: new Set() };
        host.setPointerCapture(event.pointerId);
        eraseAt(stage, point, true);
      } else if (isShapeTool(tools.tool)) {
        shaping = {
          pointerId: event.pointerId,
          tool: tools.tool,
          start: point,
          startScreen: where,
          points: [point],
          moved: false,
        };
        host.setPointerCapture(event.pointerId);
      }
    };

    const finishShape = (
      stage: Konva.Stage,
      done: NonNullable<typeof shaping>,
      end: Point,
    ) => {
      const tools = latest.current.drawing;
      if (!tools || !done.moved) return;
      const { scale } = readView(stage);
      const data: DrawingData | null =
        done.tool === "stroke"
          ? (() => {
              const points = simplifyStroke([...done.points, end], scale);
              return points ? { kind: "stroke" as const, points } : null;
            })()
          : shapeFromDrag(done.tool, done.start, end, scale);
      if (data) tools.onShape(data);
    };

    const twoTouches = (): [Point, Point] | null => {
      const [a, b] = [...touches.values()];
      return a && b ? [a, b] : null;
    };

    const onWheel = (event: WheelEvent) => {
      const stage = stageOf();
      if (!stage) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 400 : 1;
      const view = readView(stage);
      writeView(
        stage,
        zoomAround(
          view,
          local(event),
          view.scale * Math.exp((-event.deltaY * unit) / 400),
        ),
      );
    };

    const onPointerDown = (event: PointerEvent) => {
      const stage = stageOf();
      if (!stage) return;
      const press = (clear: boolean) => {
        if (latest.current.zonePick) {
          const where = local(event);
          zoning = {
            pointerId: event.pointerId,
            start: mapPoint(stage, where),
            startScreen: where,
            moved: false,
          };
          host.setPointerCapture(event.pointerId);
          return;
        }
        if ((latest.current.drawing?.tool ?? "select") === "select")
          pressOnToken(stage, event, clear);
        else pressDraw(stage, event);
      };
      if (event.pointerType === "mouse" || event.pointerType === "pen") {
        if (event.button === 1 || (event.button === 0 && space)) {
          event.preventDefault();
          host.setPointerCapture(event.pointerId);
          pan = { id: event.pointerId, last: local(event) };
        } else if (event.button === 0) {
          press(true);
        }
        return;
      }
      if (event.pointerType !== "touch") return;
      touches.set(event.pointerId, local(event));
      host.setPointerCapture(event.pointerId);
      pair = twoTouches();
      // A second finger ends a drag, a stroke or an erase: from here on it is a pinch.
      if (touches.size > 1) {
        cancelDrag();
        cancelGif();
        cancelShape();
        cancelZone();
        erasing = null;
        tap = null;
      } else press(false);
    };

    const onPointerMove = (event: PointerEvent) => {
      const stage = stageOf();
      if (!stage) return;
      if (tap && tap.pointerId === event.pointerId) {
        const now = local(event);
        if (
          Math.hypot(now.x - tap.start.x, now.y - tap.start.y) >= DRAG_THRESHOLD
        )
          tap = null;
      }
      if (drag && drag.pointerId === event.pointerId) {
        const now = local(event);
        if (touches.has(event.pointerId)) touches.set(event.pointerId, now);
        if (
          !drag.moved &&
          Math.hypot(now.x - drag.start.x, now.y - drag.start.y) <
            DRAG_THRESHOLD
        ) {
          return;
        }
        drag.moved = true;
        const point = mapPoint(stage, now);
        drag.last = { x: point.x - drag.grab.x, y: point.y - drag.grab.y };
        latest.current.edit?.onDragMove(drag.id, drag.last);
        return;
      }
      if (gifDrag && gifDrag.pointerId === event.pointerId) {
        const now = local(event);
        if (touches.has(event.pointerId)) touches.set(event.pointerId, now);
        const from = gifDrag.startScreen;
        const far = Math.hypot(now.x - from.x, now.y - from.y);
        if (!gifDrag.moved && far < DRAG_THRESHOLD) return;
        gifDrag.moved = true;
        latest.current.drawing?.onGifDrag(
          gifDrag.id,
          movedGif(gifDrag, mapPoint(stage, now)),
        );
        return;
      }
      if (shaping && shaping.pointerId === event.pointerId) {
        const now = local(event);
        if (touches.has(event.pointerId)) touches.set(event.pointerId, now);
        const current = shaping;
        if (
          !current.moved &&
          Math.hypot(
            now.x - current.startScreen.x,
            now.y - current.startScreen.y,
          ) < MIN_SHAPE_SCREEN_PIXELS
        ) {
          return;
        }
        current.moved = true;
        const point = mapPoint(stage, now);
        const { color, thickness } = latest.current.drawing ?? {
          color: "#dc2626",
          thickness: 10,
        };
        if (current.tool === "stroke") {
          if (current.points.length < MAX_RAW_POINTS)
            current.points.push(point);
          previewRef.current = { points: current.points, color, thickness };
        } else {
          const data = previewShape(current.tool, current.start, point);
          previewRef.current = data ? { data, color, thickness } : null;
        }
        paintPreview();
        return;
      }
      if (zoning && zoning.pointerId === event.pointerId) {
        const now = local(event);
        if (touches.has(event.pointerId)) touches.set(event.pointerId, now);
        if (
          !zoning.moved &&
          Math.hypot(
            now.x - zoning.startScreen.x,
            now.y - zoning.startScreen.y,
          ) < DRAG_THRESHOLD
        ) {
          return;
        }
        zoning.moved = true;
        latest.current.zonePick?.onRect(
          rectFromCorners(zoning.start, mapPoint(stage, now)),
        );
        return;
      }
      if (erasing && erasing.pointerId === event.pointerId) {
        if (touches.has(event.pointerId))
          touches.set(event.pointerId, local(event));
        eraseAt(stage, mapPoint(stage, local(event)), false);
        return;
      }
      if (pan && pan.id === event.pointerId) {
        const now = local(event);
        const view = readView(stage);
        writeView(stage, {
          ...view,
          x: view.x + now.x - pan.last.x,
          y: view.y + now.y - pan.last.y,
        });
        pan.last = now;
        return;
      }
      if (!touches.has(event.pointerId)) return;
      touches.set(event.pointerId, local(event));
      const next = twoTouches();
      if (pair && next)
        writeView(stage, pinchView(readView(stage), pair, next));
      pair = next;
    };

    const onPointerEnd = (event: PointerEvent) => {
      if (drag && drag.pointerId === event.pointerId) {
        const done = drag;
        drag = null;
        if (!done.moved && event.type !== "pointercancel")
          latest.current.edit?.onTap(done.id);
        if (done.moved) {
          if (event.type === "pointercancel") {
            latest.current.edit?.onDragCancel(done.id, done.from);
          } else {
            latest.current.edit?.onDragEnd(done.id, done.last, done.from);
          }
        }
      }
      if (gifDrag && gifDrag.pointerId === event.pointerId) {
        const stage = stageOf();
        if (stage && gifDrag.moved && event.type !== "pointercancel") {
          latest.current.drawing?.onGifMove(
            gifDrag.id,
            movedGif(gifDrag, mapPoint(stage, local(event))),
          );
          gifDrag = null;
        } else cancelGif();
      }
      if (shaping && shaping.pointerId === event.pointerId) {
        const done = shaping;
        const stage = stageOf();
        cancelShape();
        if (stage && event.type !== "pointercancel")
          finishShape(stage, done, mapPoint(stage, local(event)));
      }
      if (zoning && zoning.pointerId === event.pointerId) {
        const done = zoning;
        zoning = null;
        const stage = stageOf();
        if (stage && done.moved && event.type !== "pointercancel") {
          latest.current.zonePick?.onPick(
            rectFromCorners(done.start, mapPoint(stage, local(event))),
          );
        }
        // A click that did not drag draws nothing and leaves the mode on.
        if (done.moved) latest.current.zonePick?.onDone();
      }
      if (erasing && erasing.pointerId === event.pointerId) erasing = null;
      if (tap && tap.pointerId === event.pointerId) {
        const stage = stageOf();
        tap = null;
        if (stage && event.type !== "pointercancel")
          latest.current.onTap?.(
            mapPoint(stage, local(event)),
            readView(stage).scale,
          );
      }
      if (pan && pan.id === event.pointerId) pan = null;
      if (touches.delete(event.pointerId)) pair = twoTouches();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        cancelDrag();
        cancelGif();
        cancelShape();
        cancelZone();
        // Escape also leaves the mode of choosing a zone.
        latest.current.zonePick?.onDone();
      }
      if (event.code === "Space" && !isTypingTarget(event.target)) {
        space = true;
        host.style.cursor = "grab";
        event.preventDefault();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        space = false;
        host.style.cursor = "";
      }
    };

    host.addEventListener("wheel", onWheel, { passive: false });
    host.addEventListener("pointerdown", onPointerDown);
    host.addEventListener("pointermove", onPointerMove);
    host.addEventListener("pointerup", onPointerEnd);
    host.addEventListener("pointercancel", onPointerEnd);
    // Stops the browser's own middle-click scrolling.
    host.addEventListener("mousedown", (e) => {
      if (e.button === 1) e.preventDefault();
    });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      host.removeEventListener("wheel", onWheel);
      host.removeEventListener("pointerdown", onPointerDown);
      host.removeEventListener("pointermove", onPointerMove);
      host.removeEventListener("pointerup", onPointerEnd);
      host.removeEventListener("pointercancel", onPointerEnd);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [interactive]);

  return (
    <div
      ref={hostRef}
      className={`size-full overflow-hidden ${
        zonePick || (drawing && drawing.tool !== "select")
          ? "cursor-crosshair"
          : ""
      }`}
      style={{ touchAction: "none" }}
      data-tool={zonePick ? "zone" : (drawing?.tool ?? "select")}
      // What is drawn, in words, for tests and tools: map state and grid as drawn now.
      data-testid="board-stage"
      data-map={mapImage ? "loaded" : scene.mapAssetId ? "loading" : "none"}
      // How many cells of a dungeon the table sees.
      data-dungeon={
        plan ? cellsIn(plan.floor) - cellsIn(plan.dark ?? []) : undefined
      }
      data-grid={`${gridSize},${gridOffsetX},${gridOffsetY}`}
      data-grid-visible={gridVisible}
      data-places={scene.places?.map((p) => `${p.x},${p.y}`).join(";")}
      data-turn={marks?.turn.join(" ") || undefined}
      data-down={marks?.down.join(" ") || undefined}
      data-zone-preview={
        zonePreview
          ? `${zonePreview.x},${zonePreview.y},${zonePreview.width},${zonePreview.height}`
          : undefined
      }
    >
      {width > 0 && height > 0 && (
        <Stage ref={stageRef} width={width} height={height} listening={false}>
          <Layer listening={false}>
            {planImage && (
              <Image
                image={planImage}
                width={planImage.width}
                height={planImage.height}
              />
            )}
            {mapImage && (
              <Image
                image={mapImage}
                width={mapImage.naturalWidth}
                height={mapImage.naturalHeight}
              />
            )}
            <Shape sceneFunc={drawGrid} listening={false} />
          </Layer>
          {scene.places && (
            <Layer listening={false}>
              {scene.places.map((place) => {
                const chosen = place.id === selectedPlaceId;
                return (
                  <Group key={place.id} x={place.x} y={place.y}>
                    {/* A dark ring under a light one: it shows on any map. */}
                    <Circle
                      radius={PLACE_RADIUS}
                      stroke="#0f172a"
                      strokeWidth={chosen ? 14 : 8}
                      perfectDrawEnabled={false}
                    />
                    <Circle
                      radius={PLACE_RADIUS}
                      stroke={chosen ? "#facc15" : "#ffffff"}
                      strokeWidth={chosen ? 8 : 4}
                      // Dashed until it has a map of its own.
                      dash={
                        linkedPlaceIds?.has(place.id) ? undefined : [14, 10]
                      }
                      fill={
                        linkedPlaceIds?.has(place.id)
                          ? "rgba(250, 204, 21, 0.3)"
                          : undefined
                      }
                      perfectDrawEnabled={false}
                    />
                  </Group>
                );
              })}
            </Layer>
          )}
          <GifLayer drawings={scene.drawings} apiKey={giphyKey ?? null} />
          {halo && (
            <Layer listening={false}>
              <DrawingNode drawing={halo} />
            </Layer>
          )}
          <Layer listening={false}>
            {scene.drawings.map(
              (item) =>
                item.data.kind !== "gif" && (
                  <DrawingNode key={item.id} drawing={item} />
                ),
            )}
          </Layer>
          <Layer listening={false}>
            {scene.tokens.map((token) => (
              <TokenNode
                key={token.id}
                token={token}
                selected={token.id === selectedId}
                down={marks?.down.includes(token.id) ?? false}
              />
            ))}
            {scene.tokens.map(
              (token) =>
                marks?.turn.includes(token.id) && (
                  <TurnRing key={`turn-${token.id}`} token={token} />
                ),
            )}
          </Layer>
          <Layer ref={previewLayerRef} listening={false}>
            <Shape sceneFunc={drawPreview} listening={false} />
          </Layer>
          {zonePreview && (
            <Layer listening={false}>
              <Shape sceneFunc={drawZone} listening={false} />
            </Layer>
          )}
        </Stage>
      )}
    </div>
  );
}
