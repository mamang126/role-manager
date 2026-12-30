import type Konva from "konva";
import {
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  type Ref,
} from "react";
import {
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
import type { BoardDrawing, BoardScene, BoardToken } from "./boardState";
import { hitToken } from "./tokenGeometry";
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
}

/**
 * What the game master can do to a token with the pointer (F4-8). Absent for a display, and
 * while the scene is not ready to be edited.
 */
export interface TokenEditing {
  onSelect(tokenId: string | null): void;
  /** The token follows the pointer: `position` is its top-left corner, not yet saved. */
  onDragMove(tokenId: string, position: Point): void;
  /** Let go after moving it. `from` is where it started. */
  onDragEnd(tokenId: string, position: Point, from: Point): void;
  /** A second finger, Escape or a cancelled touch: the token goes back. */
  onDragCancel(tokenId: string, from: Point): void;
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
  ref?: Ref<BoardViewControls>;
}

// Everything on the canvas is in map units; the stage's transform is the view.
// Layers, from the bottom: map and grid, drawings, tokens. None listens: the DOM handlers
// below do the gestures, and they find the token under the pointer with `hitToken` (a
// rectangle test), so there is no hit canvas to redraw however many tokens there are.

const GRID_DARK = "rgba(15, 23, 42, 0.45)";
const GRID_LIGHT = "rgba(255, 255, 255, 0.45)";

function readView(stage: Konva.Stage): View {
  return { x: stage.x(), y: stage.y(), scale: stage.scaleX() };
}

function writeView(stage: Konva.Stage, view: View) {
  stage.scale({ x: view.scale, y: view.scale });
  stage.position({ x: view.x, y: view.y });
  stage.batchDraw();
}

const TokenNode = memo(function TokenNode({
  token,
  selected,
}: {
  token: BoardToken;
  selected: boolean;
}) {
  const image = useAssetImage(token.assetId);
  const hidden = token.hidden === true;
  const fontSize = Math.max(8, Math.min(token.height * 0.28, 28));
  return (
    <Group
      x={token.x}
      y={token.y}
      opacity={hidden ? 0.55 : isPendingId(token.id) ? 0.7 : 1}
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
          wrap="none"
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
  ref,
}: BoardCanvasProps) {
  const stageRef = useRef<Konva.Stage>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const mapImage = useAssetImage(scene.mapAssetId);
  const { gridSize, gridOffsetX, gridOffsetY } = scene;

  // The grid is one shape that draws only the lines the view shows, so it costs the same
  // at any zoom and on a map of any size.
  const drawGrid = useCallback(
    (ctx: Konva.Context, shape: Konva.Shape) => {
      const stage = shape.getStage();
      if (!stage) return;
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
    [gridSize, gridOffsetX, gridOffsetY],
  );

  function fit() {
    const stage = stageRef.current;
    if (!stage || width === 0 || height === 0) return;
    const bounds = mapImage
      ? {
          x: 0,
          y: 0,
          width: mapImage.naturalWidth,
          height: mapImage.naturalHeight,
        }
      : contentBounds(scene);
    writeView(stage, fitView(bounds, { width, height }));
  }

  const fitRef = useRef(fit);
  fitRef.current = fit;
  // What the gesture handlers (installed once) need to read fresh.
  const latest = useRef({ scene, edit });
  latest.current = { scene, edit };
  const ready = width > 0 && height > 0;
  // Fit again only for another scene, another map, or (a display) another screen size.
  const fitKey = `${scene.sceneId}|${mapImage?.src ?? ""}|${interactive ? "" : `${width}x${height}`}`;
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
        if (clear) editing.onSelect(null);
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
      if (event.pointerType === "mouse") {
        if (event.button === 1 || (event.button === 0 && space)) {
          event.preventDefault();
          host.setPointerCapture(event.pointerId);
          pan = { id: event.pointerId, last: local(event) };
        } else if (event.button === 0) {
          pressOnToken(stage, event, true);
        }
        return;
      }
      if (event.pointerType !== "touch") return;
      touches.set(event.pointerId, local(event));
      host.setPointerCapture(event.pointerId);
      pair = twoTouches();
      // A second finger ends a drag: from here on it is a pinch.
      if (touches.size > 1) cancelDrag();
      else pressOnToken(stage, event, false);
    };

    const onPointerMove = (event: PointerEvent) => {
      const stage = stageOf();
      if (!stage) return;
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
        if (done.moved) {
          if (event.type === "pointercancel") {
            latest.current.edit?.onDragCancel(done.id, done.from);
          } else {
            latest.current.edit?.onDragEnd(done.id, done.last, done.from);
          }
        }
      }
      if (pan && pan.id === event.pointerId) pan = null;
      if (touches.delete(event.pointerId)) pair = twoTouches();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancelDrag();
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
      className="size-full overflow-hidden"
      style={{ touchAction: "none" }}
      // What is drawn, in words, for tests and tools: map state and grid as drawn now.
      data-testid="board-stage"
      data-map={mapImage ? "loaded" : scene.mapAssetId ? "loading" : "none"}
      data-grid={`${gridSize},${gridOffsetX},${gridOffsetY}`}
    >
      {width > 0 && height > 0 && (
        <Stage ref={stageRef} width={width} height={height} listening={false}>
          <Layer listening={false}>
            {mapImage && (
              <Image
                image={mapImage}
                width={mapImage.naturalWidth}
                height={mapImage.naturalHeight}
              />
            )}
            <Shape sceneFunc={drawGrid} listening={false} />
          </Layer>
          <Layer listening={false}>
            {scene.drawings.map((drawing) => (
              <DrawingNode key={drawing.id} drawing={drawing} />
            ))}
          </Layer>
          <Layer listening={false}>
            {scene.tokens.map((token) => (
              <TokenNode
                key={token.id}
                token={token}
                selected={token.id === selectedId}
              />
            ))}
          </Layer>
        </Stage>
      )}
    </div>
  );
}
