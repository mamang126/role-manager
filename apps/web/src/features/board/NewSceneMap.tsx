import { Button } from "@role-manager/ui";
import { lazy, Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMapgenText } from "../../i18n/mapgen";
import { MAP_ACCEPT, uploadMap } from "./uploadMap";
import type { SceneActions } from "./useBoardConnection";

/**
 * A kingdom is not played square by square: the grid starts hidden. Its size still says how
 * big a new token is, in pixels of the image.
 */
const REALM_GRID = { gridSize: 75, gridVisible: false };
// The generator is only loaded when it is opened.
const MapGeneratorDialog = lazy(() => import("../mapgen/MapGeneratorDialog"));

interface NewSceneMapProps {
  roomId: string;
  /** The name of the scene being created. */
  name(): string;
  disabled: boolean;
  create: SceneActions["create"];
  onCreated(): void;
}

/** The two ways of creating a scene that already has its map: an image or a generated one. */
export function NewSceneMap({
  roomId,
  name,
  disabled,
  create,
  onCreated,
}: NewSceneMapProps) {
  const { t } = useTranslation();
  const text = useMapgenText();
  const [generating, setGenerating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Uploads the image and creates the scene. Resolves to a message if it could not. */
  async function createWith(
    file: File,
    grid?: { gridSize: number; gridVisible: boolean },
  ): Promise<string | null> {
    const result = await uploadMap(roomId, file);
    if (!result.ok) return t(`board.map.errors.${result.error}`);
    const sent = create(name(), {
      mapAssetId: result.assetId,
      ...grid,
    });
    if (!sent) return text("uploadFailed");
    onCreated();
    return null;
  }

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(null);
    setUploading(true);
    setError(await createWith(file));
    setUploading(false);
  }

  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => setGenerating(true)}
        >
          {text("open")}
        </Button>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        {text("upload")}
        <input
          type="file"
          accept={MAP_ACCEPT}
          disabled={disabled || uploading}
          onChange={(event) => void onFile(event)}
          className="text-sm"
        />
      </label>
      <div aria-live="polite">
        {uploading && <p className="text-sm">{t("board.map.uploading")}</p>}
        {error && (
          <p role="alert" className="text-sm font-medium">
            {error}
          </p>
        )}
      </div>
      {generating && (
        <Suspense fallback={<p role="status">{text("working")}</p>}>
          <MapGeneratorDialog
            onUse={(file) => createWith(file, REALM_GRID)}
            onClose={() => setGenerating(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
