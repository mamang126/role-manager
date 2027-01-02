import type { ComponentProps, KeyboardEvent, Ref, RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { BoardScene } from "./boardState";
import { BoardCanvas, type BoardViewControls } from "./BoardCanvas";
import type { ZoneRect } from "./zone";

type CanvasProps = Omit<
  ComponentProps<typeof BoardCanvas>,
  "scene" | "width" | "height" | "ref" | "focus"
>;

/** The picture of the board and how it is framed: whole for the game master, a zone for a screen. */
export function BoardStage({
  isDisplay,
  hostRef,
  size,
  scene,
  zone,
  box,
  controls,
  canvas,
  onKeyDown,
  describedBy,
}: {
  isDisplay: boolean;
  hostRef: RefObject<HTMLDivElement | null>;
  size: { width: number; height: number };
  scene: BoardScene | null;
  /** A display shows only this part of the map, as large as it fits. */
  zone: ZoneRect | null;
  box: ZoneRect | null;
  controls: Ref<BoardViewControls>;
  canvas: CanvasProps;
  onKeyDown(event: KeyboardEvent): void;
  describedBy?: string;
}) {
  const { t } = useTranslation();
  return (
    <div
      ref={hostRef}
      // The canvas is a picture for the eyes; its content is described below.
      role="img"
      aria-label={t("board.canvasLabel", {
        tokens: scene?.tokens.length ?? 0,
        drawings: scene?.drawings.length ?? 0,
      })}
      aria-describedby={describedBy}
      tabIndex={isDisplay ? undefined : 0}
      onKeyDown={onKeyDown}
      data-testid="board-canvas"
      className={
        isDisplay
          ? "relative size-full overflow-hidden bg-[#0b1210]"
          : "absolute inset-0 overflow-hidden bg-board focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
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
            marks={canvas.marks}
            giphyKey={canvas.giphyKey}
          />
        </div>
      )}
      {scene && !(box && zone) && (
        <BoardCanvas
          ref={controls}
          scene={scene}
          width={size.width}
          height={size.height}
          {...canvas}
        />
      )}
    </div>
  );
}
