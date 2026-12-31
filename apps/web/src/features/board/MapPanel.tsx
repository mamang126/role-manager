import { Button } from "@role-manager/ui";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useGridToggleText } from "../../i18n/gridToggle";
import { useMapgenText } from "../../i18n/mapgen";
import type { BoardScene } from "./boardState";
import type { BoardAnswer, SceneActions } from "./useBoardConnection";
import { MAP_ACCEPT, uploadMap, type UploadErrorKey } from "./uploadMap";
import {
  GRID_MAX,
  GRID_MIN,
  clampGridSize,
  gridChanges,
  normalizeGrid,
  nudgeGrid,
  parseGridNumber,
  type GridDraft,
} from "./view";

const inputClass =
  "h-9 w-24 rounded-md border border-border bg-background px-2";

interface GridEditorProps {
  saved: GridDraft;
  onSave(changes: NonNullable<ReturnType<typeof gridChanges>>): void;
  /** The grid to draw instead of the saved one, or `null` to draw the saved one. */
  onPreview(draft: GridDraft | null): void;
  status: string | null;
}

/**
 * Size and offset of the grid, with number boxes and sliders. What is typed or dragged is
 * only drawn here; it is sent when saved: with the button or when a slider is let go.
 * Nothing is sent while dragging.
 */
function GridEditor({ saved, onSave, onPreview, status }: GridEditorProps) {
  const { t } = useTranslation();
  const base = normalizeGrid(saved, saved);
  const [texts, setTexts] = useState({
    size: String(base.size),
    x: String(base.offsetX),
    y: String(base.offsetY),
  });
  const size = clampGridSize(parseGridNumber(texts.size, base.size), base.size);
  const draft = normalizeGrid(
    {
      size,
      offsetX: parseGridNumber(texts.x, base.offsetX),
      offsetY: parseGridNumber(texts.y, base.offsetY),
    },
    base,
  );
  const changes = gridChanges(saved, draft);
  const dirty = changes !== null;

  useEffect(() => {
    onPreview(dirty ? draft : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, draft.size, draft.offsetX, draft.offsetY]);
  useEffect(() => () => onPreview(null), [onPreview]);

  function show(next: GridDraft) {
    setTexts({
      size: String(next.size),
      x: String(next.offsetX),
      y: String(next.offsetY),
    });
  }

  function commit() {
    if (!changes) return;
    show(draft);
    onSave(changes);
  }

  function onOffsetKey(event: React.KeyboardEvent) {
    const next = nudgeGrid(draft, event.key, event.shiftKey);
    if (!next) return;
    event.preventDefault();
    show(next);
  }

  function field(
    id: string,
    label: string,
    rangeLabel: string,
    key: "size" | "x" | "y",
    range: { min: number; max: number },
  ) {
    const value =
      key === "size" ? draft.size : key === "x" ? draft.offsetX : draft.offsetY;
    const onKeyDown = key === "size" ? undefined : onOffsetKey;
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <div className="flex items-center gap-2">
          <input
            id={id}
            type="number"
            inputMode="numeric"
            step={1}
            min={range.min}
            max={range.max}
            value={texts[key]}
            onChange={(event) =>
              setTexts({ ...texts, [key]: event.target.value })
            }
            onBlur={() => show(draft)}
            onKeyDown={onKeyDown}
            className={inputClass}
          />
          <input
            type="range"
            aria-label={rangeLabel}
            min={range.min}
            max={range.max}
            step={1}
            value={value}
            onChange={(event) =>
              setTexts({ ...texts, [key]: event.target.value })
            }
            onKeyDown={onKeyDown}
            onPointerUp={commit}
            className="min-w-32 flex-1"
          />
        </div>
      </div>
    );
  }

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-base font-semibold">
        {t("board.map.grid.title")}
      </legend>
      <p className="text-sm text-muted-foreground">
        {t("board.map.grid.help")}
      </p>
      {field(
        "grid-size",
        t("board.map.grid.size"),
        t("board.map.grid.sizeRange"),
        "size",
        {
          min: GRID_MIN,
          max: GRID_MAX,
        },
      )}
      {field(
        "grid-x",
        t("board.map.grid.offsetX"),
        t("board.map.grid.offsetXRange"),
        "x",
        {
          min: 0,
          max: draft.size - 1,
        },
      )}
      {field(
        "grid-y",
        t("board.map.grid.offsetY"),
        t("board.map.grid.offsetYRange"),
        "y",
        {
          min: 0,
          max: draft.size - 1,
        },
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" disabled={!dirty} onClick={commit}>
          {t("board.map.grid.save")}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={!dirty}
          onClick={() => show(base)}
        >
          {t("board.map.grid.reset")}
        </Button>
      </div>
      <p role="status" className="text-sm">
        {dirty
          ? t("board.map.grid.dirty")
          : (status ?? t("board.map.grid.clean"))}
      </p>
    </fieldset>
  );
}

type Pending = { id: string; kind: "grid" | "map" | "clear" };
type Notice = { ok: boolean; text: string };

interface MapPanelProps {
  roomId: string;
  scene: BoardScene;
  actions: SceneActions;
  answer: BoardAnswer | undefined;
  onPreview(draft: GridDraft | null): void;
}

/**
 * The game master's map and grid of the scene being prepared: upload or remove the image,
 * and line the grid up with it. A scene with no image is a plain board with the grid.
 */
export function MapPanel({
  roomId,
  scene,
  actions,
  answer,
  onPreview,
}: MapPanelProps) {
  const { t } = useTranslation();
  const gridText = useGridToggleText();
  const mapText = useMapgenText();
  // The map and the grid of a dungeon are the dungeon itself: only showing it is a choice.
  const dungeon = Boolean(scene.gmDungeon);
  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  // The answer to the change we sent (and only that one) says if it was saved.
  useEffect(() => {
    if (!pending || !answer || answer.requestId !== pending.id) return;
    setPending(null);
    if (!answer.reason) {
      setNotice({
        ok: true,
        text: t(
          pending.kind === "grid"
            ? "board.map.grid.savedOk"
            : pending.kind === "map"
              ? "board.map.saved"
              : "board.map.removed",
        ),
      });
    } else {
      const key =
        answer.reason === "conflict" || answer.reason === "invalid_asset"
          ? answer.reason
          : "notSaved";
      setNotice({ ok: false, text: t(`board.map.errors.${key}`) });
    }
  }, [answer, pending, t]);

  function send(
    kind: Pending["kind"],
    changes: Parameters<SceneActions["updateScene"]>[1],
  ) {
    const id = actions.updateScene(scene.sceneId, changes);
    if (id === null) {
      setNotice({ ok: false, text: t("board.map.errors.notConnected") });
      return;
    }
    setPending({ id, kind });
    setNotice(null);
  }

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setNotice(null);
    setUploading(true);
    const result = await uploadMap(roomId, file);
    setUploading(false);
    if (!result.ok) {
      const key: UploadErrorKey = result.error;
      setNotice({ ok: false, text: t(`board.map.errors.${key}`) });
      return;
    }
    send("map", { mapAssetId: result.assetId });
  }

  return (
    <section
      aria-labelledby="map-panel-title"
      className="flex flex-col gap-4 rounded-md border border-border p-3"
    >
      <h2 id="map-panel-title" className="text-lg font-semibold">
        {t("board.map.title")}
      </h2>
      {dungeon ? (
        <p className="text-sm text-muted-foreground">{mapText("panel.map")}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{t("board.map.help")}</p>

          <div className="flex flex-col gap-2">
            <label htmlFor="map-file" className="text-sm font-medium">
              {t("board.map.file")}
            </label>
            <input
              id="map-file"
              type="file"
              accept={MAP_ACCEPT}
              disabled={uploading}
              onChange={(event) => void onFile(event)}
              className="text-sm"
            />
            <p className="text-sm">
              {scene.mapAssetId ? t("board.map.hasMap") : t("board.map.noMap")}
            </p>
            {scene.mapAssetId && (
              <div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => send("clear", { mapAssetId: null })}
                >
                  {t("board.map.remove")}
                </Button>
              </div>
            )}
          </div>
        </>
      )}

      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={scene.gridVisible}
          disabled={pending !== null}
          onChange={(event) =>
            send("grid", { gridVisible: event.target.checked })
          }
        />
        {gridText("visible")}
      </label>
      {!scene.gridVisible && (
        <p className="text-sm text-muted-foreground">{gridText("hidden")}</p>
      )}

      {!dungeon && (
        <GridEditor
          key={`${scene.sceneId}|${scene.gridSize}|${scene.gridOffsetX}|${scene.gridOffsetY}`}
          saved={{
            size: scene.gridSize,
            offsetX: scene.gridOffsetX,
            offsetY: scene.gridOffsetY,
          }}
          onSave={(changes) => send("grid", changes)}
          onPreview={onPreview}
          status={pending?.kind === "grid" ? t("board.map.grid.saving") : null}
        />
      )}

      <div aria-live="polite">
        {uploading && <p>{t("board.map.uploading")}</p>}
        {notice &&
          (notice.ok ? (
            <p role="status">{notice.text}</p>
          ) : (
            <p role="alert" className="font-medium">
              {notice.text}
            </p>
          ))}
      </div>
    </section>
  );
}
