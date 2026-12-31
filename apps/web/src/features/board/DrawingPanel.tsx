import { Button } from "@role-manager/ui";
import { BOARD_MAX_DRAWINGS } from "@role-manager/protocol";
import { useDrawingText, type DrawingText } from "../../i18n/drawing";
import { useTokenText } from "../../i18n/tokens";
import { useGifText } from "../../i18n/gifs";
import { resizeBox } from "../gifs/size";
import type { BoardDrawing } from "./boardState";
import {
  BOARD_TOOLS,
  DRAWING_COLORS,
  DRAWING_THICKNESSES,
  type BoardTool,
} from "./drawingGeometry";
import { isPendingId } from "./tokenOutbox";
import type { DrawingActions, TokenNotice } from "./useBoardConnection";

function ColorChoice({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
}) {
  const tk = useTokenText();
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {DRAWING_COLORS.map((color) => {
        const chosen = color.value === value;
        return (
          <button
            key={color.id}
            type="button"
            aria-pressed={chosen}
            onClick={() => onChange(color.value)}
            className={`flex h-9 items-center gap-1 rounded-md border px-2 text-sm ${
              chosen
                ? "border-2 border-foreground font-semibold"
                : "border-border"
            }`}
          >
            <span
              aria-hidden="true"
              className="inline-block size-4 rounded-full border border-black/30"
              style={{ backgroundColor: color.value }}
            />
            {tk(`colors.${color.id}`)}
          </button>
        );
      })}
    </div>
  );
}

function ThicknessChoice({
  label,
  value,
  onChange,
  dt,
}: {
  label: string;
  value: number;
  onChange(value: number): void;
  dt: DrawingText;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {DRAWING_THICKNESSES.map((item) => {
        const chosen = item.value === value;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={chosen}
            onClick={() => onChange(item.value)}
            className={`flex h-9 items-center gap-2 rounded-md border px-2 text-sm ${
              chosen
                ? "border-2 border-foreground font-semibold"
                : "border-border"
            }`}
          >
            <span
              aria-hidden="true"
              className="inline-block w-6 rounded-full bg-foreground"
              style={{ height: Math.max(2, item.value / 4) }}
            />
            {dt(`thicknesses.${item.id}`)}
          </button>
        );
      })}
    </div>
  );
}

/** What a drawing is called in the list: its kind and its place in the scene. */
export function drawingName(
  dt: DrawingText,
  drawing: BoardDrawing,
  index: number,
): string {
  const name = dt("item", {
    kind: dt(`kinds.${drawing.data.kind}`),
    n: index + 1,
  });
  return drawing.hidden ? dt("hiddenSuffix", { name }) : name;
}

function DrawingEditor({
  drawing,
  name,
  actions,
  onSelect,
}: {
  drawing: BoardDrawing;
  name: string;
  actions: DrawingActions;
  onSelect(id: string | null): void;
}) {
  const dt = useDrawingText();
  const g = useGifText();
  const hidden = drawing.hidden === true;
  const gif = drawing.data.kind === "gif" ? drawing.data : null;
  return (
    <section
      aria-labelledby="drawing-editor-title"
      className="flex flex-col gap-3 rounded-md border border-border p-3"
    >
      <h3 id="drawing-editor-title" className="font-semibold">
        {dt("selected", { name })}
      </h3>
      {gif && (
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["smaller", 0.8],
              ["bigger", 1.25],
            ] as const
          ).map(([label, factor]) => (
            <Button
              key={label}
              type="button"
              variant="outline"
              onClick={() =>
                actions.update(drawing.id, { data: resizeBox(gif, factor) })
              }
            >
              {g(label)}
            </Button>
          ))}
        </div>
      )}
      <div className={gif ? "hidden" : "flex flex-col gap-1"}>
        <span className="text-sm font-medium">{dt("color")}</span>
        <ColorChoice
          label={`${dt("color")} (${dt("selected", { name })})`}
          value={drawing.color}
          onChange={(color) => {
            if (color !== drawing.color) actions.update(drawing.id, { color });
          }}
        />
      </div>
      <div className={gif ? "hidden" : "flex flex-col gap-1"}>
        <span className="text-sm font-medium">{dt("thickness")}</span>
        <ThicknessChoice
          dt={dt}
          label={`${dt("thickness")} (${dt("selected", { name })})`}
          value={drawing.thickness}
          onChange={(thickness) => {
            if (thickness !== drawing.thickness)
              actions.update(drawing.id, { thickness });
          }}
        />
      </div>
      <div className="flex flex-col gap-1">
        <div>
          <Button
            type="button"
            variant="outline"
            onClick={() => actions.update(drawing.id, { hidden: !hidden })}
          >
            {hidden ? dt("show") : dt("hide")}
          </Button>
        </div>
        <p role="status" className="text-sm">
          {hidden ? dt("isHidden") : dt("isShown")}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            actions.remove(drawing.id);
            onSelect(null);
          }}
        >
          {dt("remove")}
        </Button>
        <Button type="button" variant="outline" onClick={() => onSelect(null)}>
          {dt("deselect")}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{dt("removeHelp")}</p>
    </section>
  );
}

interface DrawingPanelProps {
  drawings: BoardDrawing[];
  tool: BoardTool;
  onTool(tool: BoardTool): void;
  color: string;
  onColor(color: string): void;
  thickness: number;
  onThickness(thickness: number): void;
  hideNew: boolean;
  onHideNew(hidden: boolean): void;
  selectedId: string | null;
  onSelect(id: string | null): void;
  actions: DrawingActions;
  canUndo: boolean;
  notice: TokenNotice | undefined;
  onDismissNotice(): void;
}

/**
 * Drawing tools of the scene being prepared: the tool in use, the colour and width of what
 * comes next, whether it is born hidden, undo, and the list of drawings with an editor for
 * the chosen one. Every change goes through the board socket (see `drawingOutbox`).
 */
export function DrawingPanel({
  drawings,
  tool,
  onTool,
  color,
  onColor,
  thickness,
  onThickness,
  hideNew,
  onHideNew,
  selectedId,
  onSelect,
  actions,
  canUndo,
  notice,
  onDismissNotice,
}: DrawingPanelProps) {
  const dt = useDrawingText();
  const selectedIndex = drawings.findIndex((d) => d.id === selectedId);
  const selected = selectedIndex >= 0 ? drawings[selectedIndex] : undefined;
  const drawing = tool !== "select" && tool !== "eraser";

  return (
    <section
      aria-labelledby="drawing-panel-title"
      className="flex flex-col gap-4 rounded-md border border-border p-3"
    >
      <h2 id="drawing-panel-title" className="text-lg font-semibold">
        {dt("title")}
      </h2>
      <p className="text-sm text-muted-foreground">{dt("help")}</p>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{dt("toolsLabel")}</span>
        <div
          role="group"
          aria-label={dt("toolsLabel")}
          className="flex flex-wrap gap-2"
        >
          {BOARD_TOOLS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={tool === id}
              onClick={() => onTool(id)}
              className={`h-10 rounded-md border px-3 text-sm ${
                tool === id
                  ? "border-2 border-foreground font-semibold"
                  : "border-border"
              }`}
            >
              {dt(`tools.${id}`)}
            </button>
          ))}
        </div>
        <p role="status" className="text-sm">
          {dt(`toolHelp.${tool}`)}
        </p>
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">{dt("color")}</span>
        <ColorChoice label={dt("color")} value={color} onChange={onColor} />
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">{dt("thickness")}</span>
        <ThicknessChoice
          dt={dt}
          label={dt("thickness")}
          value={thickness}
          onChange={onThickness}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={hideNew}
            onChange={(event) => onHideNew(event.target.checked)}
          />
          {dt("hideNew")}
        </label>
        {hideNew && drawing && (
          <p className="text-sm text-muted-foreground">{dt("hideNewHelp")}</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={!canUndo}
          onClick={() => actions.undo()}
        >
          {dt("undo")}
        </Button>
        <p className="text-sm text-muted-foreground">
          {dt("count", { drawings: drawings.length, max: BOARD_MAX_DRAWINGS })}
        </p>
      </div>
      <p className="text-sm text-muted-foreground">{dt("undoHelp")}</p>

      {notice && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-md border border-border p-2 font-medium"
        >
          <span>{dt(`notices.${notice.reason}`)}</span>
          <Button type="button" variant="outline" onClick={onDismissNotice}>
            {dt("dismiss")}
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <h3 id="drawing-list-title" className="font-semibold">
          {dt("listLabel")}
        </h3>
        <p className="text-sm text-muted-foreground">{dt("listHelp")}</p>
        {drawings.length === 0 ? (
          <p className="text-sm">{dt("listEmpty")}</p>
        ) : (
          <ul
            aria-labelledby="drawing-list-title"
            className="flex max-h-48 flex-col gap-1 overflow-y-auto"
          >
            {drawings.map((item, index) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-pressed={item.id === selectedId}
                  disabled={isPendingId(item.id)}
                  onClick={() =>
                    onSelect(item.id === selectedId ? null : item.id)
                  }
                  className={`flex w-full items-center gap-2 rounded-md border px-2 py-1 text-left text-sm ${
                    item.id === selectedId
                      ? "border-2 border-foreground font-semibold"
                      : "border-border"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="inline-block size-4 shrink-0 rounded-full border border-black/30"
                    style={{ backgroundColor: item.color }}
                  />
                  {drawingName(dt, item, index)}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {selected && !isPendingId(selected.id) ? (
        <DrawingEditor
          key={selected.id}
          drawing={selected}
          name={drawingName(dt, selected, selectedIndex)}
          actions={actions}
          onSelect={onSelect}
        />
      ) : (
        <p className="text-sm text-muted-foreground">{dt("nothingSelected")}</p>
      )}
    </section>
  );
}
