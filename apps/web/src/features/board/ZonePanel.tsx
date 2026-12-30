import { Button } from "@role-manager/ui";
import { useEffect, useState } from "react";
import { useDisplayText } from "../../i18n/displays";
import type { BoardScene } from "./boardState";
import { useAssetImage } from "./useAssetImage";
import type { BoardAnswer, SceneActions } from "./useBoardConnection";
import {
  checkZone,
  parseZoneNumber,
  sameZone,
  type ZoneError,
  type ZoneRect,
} from "./zone";

const inputClass =
  "h-9 w-28 rounded-md border border-border bg-background px-2";

const FIELDS = ["x", "y", "width", "height"] as const;
type Field = (typeof FIELDS)[number];

interface ZonePanelProps {
  scene: BoardScene;
  /** The scene is the one on the table: the zone is seen at once. */
  onTable: boolean;
  actions: SceneActions;
  answer: BoardAnswer | undefined;
  /** Choosing the zone with the pointer is on. */
  picking: boolean;
  onPicking(on: boolean): void;
  /** The last rectangle drawn on the board; `n` changes with every one. */
  picked: { rect: ZoneRect; n: number } | null;
  /** The zone to mark on the board while it is edited, or `null`. */
  onPreview(zone: ZoneRect | null): void;
}

/**
 * The game master's choice of the part of the map the screen shows (F4-12). Four numbers,
 * or a rectangle drawn on the board. What is typed is only marked on the board; it is sent
 * when «Guardar zona» is pressed.
 */
export function ZonePanel({
  scene,
  onTable,
  actions,
  answer,
  picking,
  onPicking,
  picked,
  onPreview,
}: ZonePanelProps) {
  const d = useDisplayText();
  const image = useAssetImage(scene.mapAssetId);
  const map = image
    ? { width: image.naturalWidth, height: image.naturalHeight }
    : null;
  const saved = scene.viewRect;
  const base: ZoneRect =
    saved ??
    (map
      ? { x: 0, y: 0, width: map.width, height: map.height }
      : {
          x: 0,
          y: 0,
          width: scene.gridSize * 20,
          height: scene.gridSize * 15,
        });

  // What the person typed; a box not typed in shows the saved (or default) value.
  const [typed, setTyped] = useState<Partial<Record<Field, string>>>({});
  const [pending, setPending] = useState<{
    id: string;
    kind: "save" | "whole";
  } | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  const text = (field: Field) => typed[field] ?? String(base[field]);
  const check = checkZone(
    {
      x: parseZoneNumber(text("x")),
      y: parseZoneNumber(text("y")),
      width: parseZoneNumber(text("width")),
      height: parseZoneNumber(text("height")),
    },
    map,
  );
  const edited = Object.keys(typed).length > 0;
  const draft = check.ok ? check.rect : null;
  const changed = draft !== null && !sameZone(draft, saved);
  const preview = edited && changed ? draft : null;

  useEffect(() => {
    onPreview(preview);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview?.x, preview?.y, preview?.width, preview?.height]);
  useEffect(() => () => onPreview(null), [onPreview]);

  // A rectangle drawn on the board fills the boxes.
  useEffect(() => {
    if (!picked) return;
    setTyped({
      x: String(picked.rect.x),
      y: String(picked.rect.y),
      width: String(picked.rect.width),
      height: String(picked.rect.height),
    });
    setNotice(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked?.n]);

  // The answer to what we sent (and only that) says whether it was saved.
  useEffect(() => {
    if (!pending || !answer || answer.requestId !== pending.id) return;
    setPending(null);
    if (!answer.reason) {
      setTyped({});
      setNotice({
        ok: true,
        text: d(pending.kind === "whole" ? "zone.clearedOk" : "zone.saved"),
      });
    } else {
      const key =
        answer.reason === "conflict" || answer.reason === "invalid_zone"
          ? answer.reason
          : "notSaved";
      setNotice({ ok: false, text: d(`zone.errors.${key}`) });
    }
  }, [answer, pending, d]);

  function send(kind: "save" | "whole", rect: ZoneRect | null) {
    const id = actions.setView(scene.sceneId, rect);
    if (id === null) {
      setNotice({ ok: false, text: d("zone.errors.notConnected") });
      return;
    }
    setPending({ id, kind });
    setNotice(null);
  }

  function errorText(error: ZoneError) {
    return d(`zone.errors.${error}`);
  }

  const showError = edited && !check.ok;

  return (
    <section
      aria-labelledby="zone-panel-title"
      data-testid="zone-panel"
      className="flex flex-col gap-3 rounded-md border border-border p-3"
    >
      <h2 id="zone-panel-title" className="text-lg font-semibold">
        {d("zone.title")}
      </h2>
      <p className="text-sm text-muted-foreground">{d("zone.help")}</p>
      <p className="text-sm" data-testid="zone-current">
        {saved
          ? d("zone.current", {
              width: saved.width,
              height: saved.height,
              x: saved.x,
              y: saved.y,
            })
          : d("zone.currentAll")}
      </p>
      <p className="text-sm text-muted-foreground">
        {map
          ? d("zone.mapSize", { width: map.width, height: map.height })
          : d("zone.noMap")}
      </p>
      {!onTable && <p className="text-sm">{d("zone.notShown")}</p>}

      <div className="flex flex-wrap gap-3">
        {FIELDS.map((field) => (
          <div key={field} className="flex flex-col gap-1">
            <label htmlFor={`zone-${field}`} className="text-sm font-medium">
              {d(`zone.${field}`)}
            </label>
            <input
              id={`zone-${field}`}
              type="number"
              inputMode="numeric"
              step={1}
              value={text(field)}
              onChange={(event) =>
                setTyped({ ...typed, [field]: event.target.value })
              }
              aria-invalid={showError ? true : undefined}
              className={inputClass}
            />
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          disabled={!changed || pending !== null}
          onClick={() => draft && send("save", draft)}
        >
          {d("zone.save")}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending !== null || (saved === null && !edited)}
          onClick={() => {
            setTyped({});
            if (saved !== null) send("whole", null);
          }}
        >
          {d("zone.whole")}
        </Button>
        <Button
          type="button"
          variant={picking ? "default" : "outline"}
          aria-pressed={picking}
          onClick={() => onPicking(!picking)}
        >
          {d("zone.pick")}
        </Button>
      </div>
      {picking && (
        <p role="status" className="text-sm font-medium">
          {d("zone.picking")}. {d("zone.pickHelp")}
        </p>
      )}

      <div aria-live="polite" className="flex flex-col gap-1 text-sm">
        {showError && !check.ok && (
          <p role="alert" className="font-medium">
            {check.error === "outside" && map
              ? `${errorText(check.error)} ${d("zone.mapSize", { width: map.width, height: map.height })}`
              : errorText(check.error)}
          </p>
        )}
        {edited && check.ok && changed && <p>{d("zone.dirty")}</p>}
        {pending && <p>{d("zone.saving")}</p>}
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
