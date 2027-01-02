import {
  ArrowUpRight,
  ChevronDown,
  Circle,
  Eraser,
  Eye,
  EyeOff,
  Film,
  MousePointer2,
  Pencil,
  Slash,
  Square,
  type LucideIcon,
} from "lucide-react";
import { useLayoutText } from "../../i18n/boardLayout";
import { useDrawingText } from "../../i18n/drawing";
import { useTokenText } from "../../i18n/tokens";
import { GifPicker } from "../gifs/GifPicker";
import type { Gif } from "../gifs/giphy";
import {
  BOARD_TOOLS,
  DRAWING_COLORS,
  DRAWING_THICKNESSES,
  type BoardTool,
} from "./drawingGeometry";
import { Popover } from "./Popover";

const TOOL_ICONS: Record<BoardTool, LucideIcon> = {
  select: MousePointer2,
  stroke: Pencil,
  line: Slash,
  arrow: ArrowUpRight,
  rectangle: Square,
  circle: Circle,
  eraser: Eraser,
};

const cell =
  "grid size-11 shrink-0 place-items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

interface DrawingBarProps {
  tool: BoardTool;
  onTool(tool: BoardTool): void;
  color: string;
  onColor(color: string): void;
  thickness: number;
  onThickness(thickness: number): void;
  hideNew: boolean;
  onHideNew(hidden: boolean): void;
  /** The GIPHY key, if the room has GIFs. */
  giphyKey: string | null | undefined;
  onGif(gif: Gif): void;
  /** The fold of the list of drawings, on a screen too narrow to keep it in view. */
  list?: {
    id: string;
    open: boolean;
    count: number;
    /** A drawing is chosen: its editor is in there. */
    chosen: boolean;
    onToggle(): void;
  };
}

/**
 * What the next drawing is, on one compact bar: the tool, its colour and width, whether it
 * is born hidden and, if there is a key, the GIFs. A line of help says what the tool does.
 */
export function DrawingBar({
  tool,
  onTool,
  color,
  onColor,
  thickness,
  onThickness,
  hideNew,
  onHideNew,
  giphyKey,
  onGif,
  list,
}: DrawingBarProps) {
  const dt = useDrawingText();
  const tk = useTokenText();
  const l = useLayoutText();
  const drawing = tool !== "select" && tool !== "eraser";
  const divider = "mx-1 hidden h-7 w-px shrink-0 bg-border sm:block";

  return (
    <div className="pointer-events-auto flex w-fit max-w-full flex-col gap-1 rounded-2xl border border-border bg-card p-1 shadow-lg">
      <div className="flex flex-wrap items-center">
        <div
          role="group"
          aria-label={dt("toolsLabel")}
          className="flex flex-wrap"
        >
          {BOARD_TOOLS.map((id) => {
            const Icon = TOOL_ICONS[id];
            return (
              <button
                key={id}
                type="button"
                aria-pressed={tool === id}
                aria-label={dt(`tools.${id}`)}
                title={dt(`tools.${id}`)}
                onClick={() => onTool(id)}
                className={`${cell} ${
                  tool === id
                    ? "bg-primary text-primary-foreground"
                    : "hover:bg-secondary"
                }`}
              >
                <Icon aria-hidden="true" className="size-5" />
              </button>
            );
          })}
        </div>
        <span aria-hidden="true" className={divider} />
        <div role="group" aria-label={dt("color")} className="flex flex-wrap">
          {DRAWING_COLORS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={item.value === color}
              title={tk(`colors.${item.id}`)}
              onClick={() => onColor(item.value)}
              // A bit narrower on a phone, so that the eight fit in one row.
              className={`${cell} max-sm:w-10`}
            >
              <span
                aria-hidden="true"
                className={`size-6 rounded-full border border-black/30 ${
                  item.value === color
                    ? "ring-2 ring-foreground ring-offset-2 ring-offset-card"
                    : ""
                }`}
                style={{ backgroundColor: item.value }}
              />
              <span className="sr-only">{tk(`colors.${item.id}`)}</span>
            </button>
          ))}
        </div>
        <span aria-hidden="true" className={divider} />
        <div
          role="group"
          aria-label={dt("thickness")}
          className="flex flex-wrap"
        >
          {DRAWING_THICKNESSES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={item.value === thickness}
              title={dt(`thicknesses.${item.id}`)}
              onClick={() => onThickness(item.value)}
              className={`${cell} ${
                item.value === thickness ? "bg-secondary" : "hover:bg-secondary"
              }`}
            >
              <span
                aria-hidden="true"
                className="w-6 rounded-full bg-foreground"
                style={{ height: Math.max(2, item.value / 4) }}
              />
              <span className="sr-only">{dt(`thicknesses.${item.id}`)}</span>
            </button>
          ))}
        </div>
        <span aria-hidden="true" className={divider} />
        <button
          type="button"
          aria-pressed={hideNew}
          title={dt("hideNew")}
          onClick={() => onHideNew(!hideNew)}
          className={`flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            hideNew
              ? "bg-primary text-primary-foreground"
              : "hover:bg-secondary"
          }`}
        >
          {hideNew ? (
            <EyeOff aria-hidden="true" className="size-4" />
          ) : (
            <Eye aria-hidden="true" className="size-4" />
          )}
          {l("draw.soloYo")}
          <span className="sr-only">: {dt("hideNew")}</span>
        </button>
        {giphyKey && (
          <Popover
            buttonClassName="flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            panelClassName="absolute right-0 top-full z-30 mt-1 max-h-[50dvh] w-[min(22rem,calc(100vw-1rem))] overflow-y-auto rounded-2xl border border-border bg-card p-2 shadow-xl lg:max-h-[60dvh]"
            button={
              <>
                <Film aria-hidden="true" className="size-4" />
                {l("draw.gif")}
              </>
            }
          >
            {(close) => (
              <GifPicker
                apiKey={giphyKey}
                onPick={(gif) => {
                  onGif(gif);
                  close();
                }}
              />
            )}
          </Popover>
        )}
      </div>
      <div className="flex items-center gap-2">
        <p
          role="status"
          className="min-w-0 flex-1 px-2 pb-1 text-xs text-muted-foreground"
        >
          {dt(`toolHelp.${tool}`)}
          {hideNew && drawing && ` ${dt("hideNewHelp")}`}
        </p>
        {list && (
          <button
            type="button"
            aria-expanded={list.open}
            aria-controls={list.id}
            onClick={list.onToggle}
            className={`flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              list.chosen
                ? "bg-primary text-primary-foreground"
                : "bg-secondary"
            }`}
          >
            {list.chosen ? l("draw.edit") : l("draw.list", { n: list.count })}
            <ChevronDown
              aria-hidden="true"
              className={`size-4 ${list.open ? "rotate-180" : ""}`}
            />
          </button>
        )}
      </div>
    </div>
  );
}
