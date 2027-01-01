import { Button } from "@role-manager/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMapgenText } from "../../i18n/mapgen";
import { useImageScene } from "./MapGeneration";
import { MAP_ACCEPT } from "./uploadMap";
import type { SceneActions } from "./useBoardConnection";

interface NewSceneMapProps {
  roomId: string;
  /** The name for a scene made from an image. */
  name(): string;
  disabled: boolean;
  create: SceneActions["create"];
  onGenerate(): void;
  onCreated(): void;
}

/** The two ways of creating a scene that already has its map: an image or a generated one. */
export function NewSceneMap({
  roomId,
  name,
  disabled,
  create,
  onGenerate,
  onCreated,
}: NewSceneMapProps) {
  const { t } = useTranslation();
  const text = useMapgenText();
  const createImage = useImageScene(roomId, create);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(null);
    setUploading(true);
    const failure = await createImage(file, name());
    setError(failure);
    if (!failure) onCreated();
    setUploading(false);
  }

  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={onGenerate}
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
    </div>
  );
}
