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
}

interface BoardCanvasProps {
  scene: BoardScene;
  width: number;
  height: number;
  /** The game master moves the view; a display shows what it is given. */
  interactive: boolean;
  ref?: Ref<BoardViewControls>;
}

// Everything on the canvas is in map units; the stage's transform is the view.
// Layers, from the bottom: map and grid, drawings, tokens. None listens yet: the stage's own
// handlers (below) do the gestures, and F4-8 turns the token layer on to drag tokens. A
// layer that does not listen has no hit canvas to redraw.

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

const TokenNode = memo(function TokenNode({ token }: { token: BoardToken }) {
  const image = useAssetImage(token.assetId);
  const hidden = token.hidden === true;
  const fontSize = Math.max(8, Math.min(token.height * 0.28, 28));
  return (
    <Group x={token.x} y={token.y} opacity={hidden ? 0.55 : 1}>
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
    }),
    [],
  );

  // Gestures, as DOM listeners: mouse (wheel; middle button or space and drag) and two
  // fingers. One finger does nothing here: on the game master's screen it will drag tokens (F4-8).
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
        }
        return;
      }
      if (event.pointerType !== "touch") return;
      touches.set(event.pointerId, local(event));
      host.setPointerCapture(event.pointerId);
      pair = twoTouches();
    };

    const onPointerMove = (event: PointerEvent) => {
      const stage = stageOf();
      if (!stage) return;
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
      if (pan && pan.id === event.pointerId) pan = null;
      if (touches.delete(event.pointerId)) pair = twoTouches();
    };

    const onKeyDown = (event: KeyboardEvent) => {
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
              <TokenNode key={token.id} token={token} />
            ))}
          </Layer>
        </Stage>
      )}
    </div>
  );
}
