import { DUNGEON_CELL } from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { useEffect, useState } from "react";
import { useDisplayText } from "../../i18n/displays";
import type { BoardScene } from "./boardState";
import { useAssetImage } from "./useAssetImage";
import type { BoardAnswer, SceneActions } from "./useBoardConnection";
import { checkZone, effectiveZone, type ZoneRect } from "./zone";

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
  /** What the game master has on screen now, in map units. */
  currentView(): ZoneRect | null;
}

/**
 * The game master's choice of the part of the map the screen shows (F4-12): all of it, what
 * they are looking at, or a rectangle drawn on the board. Each choice is saved at once.
 */
export function ZonePanel({
  scene,
  onTable,
  actions,
  answer,
  picking,
  onPicking,
  picked,
  currentView,
}: ZonePanelProps) {
  const d = useDisplayText();
  const image = useAssetImage(scene.mapAssetId);
  const dungeon = scene.gmDungeon?.data;
  const map = dungeon
    ? {
        width: dungeon.width * DUNGEON_CELL,
        height: dungeon.height * DUNGEON_CELL,
      }
    : image
      ? { width: image.naturalWidth, height: image.naturalHeight }
      : null;
  const saved = scene.viewRect;

  const [pending, setPending] = useState<{
    id: string;
    kind: "save" | "whole";
  } | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  // The answer to what we sent (and only that) says whether it was saved.
  useEffect(() => {
    if (!pending || !answer || answer.requestId !== pending.id) return;
    setPending(null);
    if (!answer.reason) {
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

  /** Saves the part of `rect` that lies on the map, or says why it cannot be. */
  function choose(rect: ZoneRect | null) {
    const onMap = effectiveZone(rect, map);
    if (!onMap) {
      setNotice({ ok: false, text: d("zone.errors.outside") });
      return;
    }
    const check = checkZone(onMap, map);
    if (!check.ok) {
      setNotice({ ok: false, text: d(`zone.errors.${check.error}`) });
      return;
    }
    send("save", check.rect);
  }

  useEffect(() => {
    if (picked) choose(picked.rect);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked?.n]);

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
        {saved ? d("zone.current") : d("zone.currentAll")}
      </p>
      {!onTable && <p className="text-sm">{d("zone.notShown")}</p>}

      <div className="flex flex-col gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={pending !== null || saved === null}
          onClick={() => send("whole", null)}
        >
          {d("zone.whole")}
        </Button>
        <Button
          type="button"
          disabled={pending !== null}
          onClick={() => choose(currentView())}
        >
          {d("zone.visible")}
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
