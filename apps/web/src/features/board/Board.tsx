import { Button } from "@role-manager/ui";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BoardCanvas, type BoardViewControls } from "./BoardCanvas";
import type { BoardAudience, BoardConnectionStatus } from "./connection";
import { MapPanel } from "./MapPanel";
import { SceneList } from "./SceneList";
import { useBoardConnection } from "./useBoardConnection";
import { useElementSize } from "./useElementSize";
import { ZOOM_STEP, type GridDraft } from "./view";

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
}

/**
 * The board, shared by the game master and the screen. It shows the scene the server sends
 * and nothing else: the display has nothing to touch, and what is hidden never arrives.
 */
export function Board({ audience, roomId }: BoardProps) {
  const { t } = useTranslation();
  const { state, status, actions, answer } = useBoardConnection(
    audience,
    roomId,
  );
  const [hostRef, size] = useElementSize<HTMLDivElement>();
  const controls = useRef<BoardViewControls>(null);
  const isDisplay = audience === "display";
  const { scene: held } = state;
  // The grid being adjusted is drawn at once, before it is saved (game master only).
  const [preview, setPreview] = useState<GridDraft | null>(null);
  const scene = useMemo(
    () =>
      held && preview
        ? {
            ...held,
            gridSize: preview.size,
            gridOffsetX: preview.offsetX,
            gridOffsetY: preview.offsetY,
          }
        : held,
    [held, preview],
  );

  if (audience === "gm" && !roomId) {
    return <p role="alert">{t("board.noRoom")}</p>;
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (isDisplay) return;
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

  return (
    <div className={isDisplay ? "relative size-full" : "flex flex-col gap-2"}>
      <div
        className={
          isDisplay
            ? "absolute left-2 top-2 z-10"
            : "flex flex-wrap items-center gap-2"
        }
      >
        <ConnectionStatus status={status} quiet={isDisplay} />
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
      {!isDisplay && (
        <SceneList
          scenes={state.scenes}
          selectedId={state.selectedSceneId}
          shownId={state.shownSceneId}
          selectedReady={
            scene !== null &&
            scene.sceneId === state.selectedSceneId &&
            scene.revision !== undefined
          }
          actions={actions}
        />
      )}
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
      {status === "denied" && <p role="alert">{t("board.deniedHelp")}</p>}
      {!isDisplay && (
        <p className="text-sm text-muted-foreground">{t("board.view.help")}</p>
      )}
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
            ? "size-full overflow-hidden bg-slate-900"
            : "h-[70dvh] min-h-64 w-full overflow-hidden rounded-md border border-border bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        }
      >
        {scene && (
          <BoardCanvas
            ref={controls}
            scene={scene}
            width={size.width}
            height={size.height}
            interactive={!isDisplay}
          />
        )}
      </div>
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
