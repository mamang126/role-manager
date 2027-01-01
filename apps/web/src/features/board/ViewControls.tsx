import { CircleQuestionMark, Maximize, Minus, Plus, Undo2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLayoutText } from "../../i18n/boardLayout";
import { useDrawingText } from "../../i18n/drawing";
import { AVOID_ATTRIBUTE } from "./AnchoredCard";
import { Popover } from "./Popover";

const buttonClass =
  "grid size-11 place-items-center rounded-xl hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40";

/** Undo, zoom and fit, and the help of the board, at the bottom left of the map. */
export function ViewControls({
  undoLabel,
  canUndo,
  onUndo,
  onZoomIn,
  onZoomOut,
  onFit,
  helpId,
}: {
  /** «Deshacer» for tokens, «Deshacer dibujo» for drawings. */
  undoLabel: string;
  canUndo: boolean;
  onUndo(): void;
  onZoomIn(): void;
  onZoomOut(): void;
  onFit(): void;
  helpId: string;
}) {
  const { t } = useTranslation();
  const l = useLayoutText();
  const dt = useDrawingText();
  return (
    <div
      {...{ [AVOID_ATTRIBUTE]: "" }}
      className="absolute bottom-3 left-3 z-10 flex items-center rounded-2xl border border-border bg-card p-1 shadow-lg"
    >
      <button
        type="button"
        disabled={!canUndo}
        aria-label={undoLabel}
        title={undoLabel}
        onClick={onUndo}
        className={buttonClass}
      >
        <Undo2 aria-hidden="true" className="size-5" />
      </button>
      <div
        role="group"
        aria-label={t("board.view.label")}
        className="flex items-center border-l border-border pl-1"
      >
        <button
          type="button"
          aria-label={t("board.view.zoomOut")}
          title={t("board.view.zoomOut")}
          onClick={onZoomOut}
          className={buttonClass}
        >
          <Minus aria-hidden="true" className="size-5" />
        </button>
        <button
          type="button"
          aria-label={t("board.view.zoomIn")}
          title={t("board.view.zoomIn")}
          onClick={onZoomIn}
          className={buttonClass}
        >
          <Plus aria-hidden="true" className="size-5" />
        </button>
        <button
          type="button"
          aria-label={t("board.view.fit")}
          title={t("board.view.fit")}
          onClick={onFit}
          className={buttonClass}
        >
          <Maximize aria-hidden="true" className="size-5" />
        </button>
      </div>
      <Popover
        label={l("view.help")}
        buttonClassName={buttonClass}
        panelClassName="absolute bottom-full left-0 z-20 mb-2 w-72 rounded-xl border border-border bg-card p-3 text-sm shadow-xl"
        button={<CircleQuestionMark aria-hidden="true" className="size-5" />}
      >
        <p id={helpId}>{t("board.view.help")}</p>
        <p className="mt-2">{dt("undoHelp")}</p>
      </Popover>
    </div>
  );
}
