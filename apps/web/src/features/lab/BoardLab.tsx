import type Konva from "konva";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Layer, Stage } from "react-konva";
import { TOKEN_IDS } from "./constants";
import { labWsUrl, createLabSocket, type LabSocketState } from "./labSocket";
import type { LabMove } from "./messages";
import { MapGrid } from "./MapGrid";
import { Token } from "./Token";
import { useFps } from "./useFps";
import { useWindowSize } from "./useWindowSize";
import { distance, zoomAround } from "./view";

/** The first two touch points, or null when fewer than two fingers are down. */
function twoTouches(evt: TouchEvent): [Touch, Touch] | null {
  const [first, second] = evt.touches;
  return first && second ? [first, second] : null;
}

interface Pinch {
  dist: number;
  center: { x: number; y: number };
}

/** Board (tablet or PC): draggable tokens on a 4000 x 3000 map, two-finger zoom, FPS counter. */
export default function BoardLab() {
  const { t } = useTranslation();
  const size = useWindowSize();
  const fps = useFps();
  const stageRef = useRef<Konva.Stage>(null);
  const pinchRef = useRef<Pinch | null>(null);
  const [socketState, setSocketState] = useState<LabSocketState>("connecting");

  // Socket: created in an effect and closed in its cleanup (StrictMode mounts twice in dev).
  const socketRef = useRef<ReturnType<typeof createLabSocket> | null>(null);
  const pendingRef = useRef<LabMove | null>(null);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    const socket = createLabSocket({
      url: labWsUrl(window.location),
      onState: setSocketState,
    });
    socketRef.current = socket;
    return () => {
      socket.stop();
      socketRef.current = null;
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      pendingRef.current = null;
    };
  }, []);

  // At most one move per animation frame: enough for a smooth display, and no flood of messages.
  function queueMove(id: number, x: number, y: number) {
    pendingRef.current = { type: "lab.move", id, x, y };
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      const move = pendingRef.current;
      pendingRef.current = null;
      if (move) socketRef.current?.send(move);
    });
  }

  // Coordinates relative to the stage container, from a Touch or a MouseEvent-like point.
  function toStage(point: { clientX: number; clientY: number }) {
    const rect = stageRef.current?.container().getBoundingClientRect();
    return {
      x: point.clientX - (rect?.left ?? 0),
      y: point.clientY - (rect?.top ?? 0),
    };
  }

  function onTouchStart(evt: TouchEvent) {
    const stage = stageRef.current;
    const pair = twoTouches(evt);
    if (!stage || !pair) return;
    // Two fingers: the stage pans and zooms by pinch, not by its own drag.
    stage.draggable(false);
    const a = toStage(pair[0]);
    const b = toStage(pair[1]);
    pinchRef.current = {
      dist: distance(a, b),
      center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  }

  function onTouchMove(evt: TouchEvent) {
    const stage = stageRef.current;
    const pinch = pinchRef.current;
    const pair = twoTouches(evt);
    if (!stage || !pinch || !pair) return;
    const a = toStage(pair[0]);
    const b = toStage(pair[1]);
    const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const dist = distance(a, b);
    const scale = stage.scaleX();
    // Pan by the movement of the midpoint, then zoom around the new midpoint.
    const panned = {
      x: stage.x() + (center.x - pinch.center.x),
      y: stage.y() + (center.y - pinch.center.y),
      scale,
    };
    const ratio = pinch.dist > 0 ? dist / pinch.dist : 1;
    const view = zoomAround(panned, center, scale * ratio);
    stage.scale({ x: view.scale, y: view.scale });
    stage.position({ x: view.x, y: view.y });
    stage.batchDraw();
    pinchRef.current = { dist, center };
  }

  function onTouchEnd(evt: TouchEvent) {
    const stage = stageRef.current;
    if (!stage || evt.touches.length >= 2) return;
    pinchRef.current = null;
    stage.draggable(true);
  }

  function onWheel(evt: Konva.KonvaEventObject<WheelEvent>) {
    const stage = stageRef.current;
    if (!stage) return;
    evt.evt.preventDefault();
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    const factor = evt.evt.deltaY < 0 ? 1.1 : 1 / 1.1;
    const view = zoomAround(
      { x: stage.x(), y: stage.y(), scale: stage.scaleX() },
      pointer,
      stage.scaleX() * factor,
    );
    stage.scale({ x: view.scale, y: view.scale });
    stage.position({ x: view.x, y: view.y });
    stage.batchDraw();
  }

  const stateLabel = {
    connecting: t("lab.socket.connecting"),
    open: t("lab.socket.open"),
    closed: t("lab.socket.closed"),
  }[socketState];

  return (
    <div
      className="relative h-dvh w-dvw overflow-hidden bg-slate-200"
      style={{ touchAction: "none" }}
    >
      <Stage
        ref={stageRef}
        width={size.width}
        height={size.height}
        draggable
        onTouchStart={(e) => onTouchStart(e.evt)}
        onTouchMove={(e) => onTouchMove(e.evt)}
        onTouchEnd={(e) => onTouchEnd(e.evt)}
        onWheel={onWheel}
        scale={{ x: 0.25, y: 0.25 }}
        position={{ x: 0, y: 0 }}
      >
        <MapGrid />
        <Layer>
          {TOKEN_IDS.map((id) => (
            <Token key={id} id={id} draggable onMove={queueMove} />
          ))}
        </Layer>
      </Stage>
      <div className="pointer-events-none absolute left-3 top-3 flex flex-col gap-1 rounded-lg bg-white/85 p-3 text-sm text-slate-900 shadow">
        <h1 className="text-base font-bold">{t("lab.board.title")}</h1>
        <p>{t("lab.board.hint")}</p>
        <p data-testid="fps">{t("lab.board.fps", { value: fps })}</p>
        <p>{stateLabel}</p>
      </div>
    </div>
  );
}
