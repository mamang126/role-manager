import type { Dungeon } from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { lazy, Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMapgenText } from "../../i18n/mapgen";
import { GeneratorPicker } from "./GeneratorPicker";
import { MAP_ACCEPT, uploadMap } from "./uploadMap";
import type { SceneActions } from "./useBoardConnection";

/**
 * The map generators on offer. Neither a kingdom nor a town is played square by square, so
 * their grid starts hidden; its size still says how big a new token is, in pixels of the
 * image. Each generator is only loaded when it is opened.
 *
 * A dungeon is not an image: the scene keeps the dungeon itself, so that it can be
 * uncovered bit by bit (see `DungeonDialog` below).
 */
const GENERATORS = {
  realm: {
    gridSize: 75,
    Dialog: lazy(() => import("../mapgen/MapGeneratorDialog")),
  },
  town: {
    gridSize: 48,
    Dialog: lazy(() => import("../mapgen/town/TownGeneratorDialog")),
  },
};
const DungeonDialog = lazy(
  () => import("../mapgen/dungeon/DungeonGeneratorDialog"),
);
type GeneratorId = keyof typeof GENERATORS | "dungeon";

interface NewSceneMapProps {
  roomId: string;
  /** What is typed as the name of the new scene; may be empty. */
  typedName: string;
  /** The name for a scene made from an image. */
  name(): string;
  disabled: boolean;
  create: SceneActions["create"];
  onCreated(): void;
}

/** The two ways of creating a scene that already has its map: an image or a generated one. */
export function NewSceneMap({
  roomId,
  typedName,
  name,
  disabled,
  create,
  onCreated,
}: NewSceneMapProps) {
  const { t } = useTranslation();
  const text = useMapgenText();
  /** The list of generators, or the one chosen from it. */
  const [generating, setGenerating] = useState<GeneratorId | "pick" | null>(
    null,
  );
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Uploads the image and creates the scene. Resolves to a message if it could not. */
  async function createWith(
    file: File,
    sceneName: string,
    grid?: { gridSize: number; gridVisible: boolean },
  ): Promise<string | null> {
    const result = await uploadMap(roomId, file);
    if (!result.ok) return t(`board.map.errors.${result.error}`);
    const sent = create(sceneName, {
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
    setError(await createWith(file, name()));
    setUploading(false);
  }

  function createDungeon(dungeon: Dungeon): string | null {
    // Its squares are what the game is played on: the grid starts in sight.
    const sent = create(dungeon.name, { dungeon, gridVisible: true });
    if (!sent) return text("uploadFailed");
    onCreated();
    return null;
  }

  const generator =
    generating && generating !== "pick" && generating !== "dungeon"
      ? GENERATORS[generating]
      : null;

  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => setGenerating("pick")}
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
      {generating === "pick" && (
        <GeneratorPicker
          onPick={setGenerating}
          // Picking also closes the list: that must not undo the choice.
          onClose={() => setGenerating((now) => (now === "pick" ? null : now))}
        />
      )}
      {generator && (
        <Suspense fallback={<p role="status">{text("working")}</p>}>
          <generator.Dialog
            initialName={typedName}
            onUse={(file, mapName) =>
              createWith(file, mapName, {
                gridSize: generator.gridSize,
                gridVisible: false,
              })
            }
            onClose={() => setGenerating(null)}
          />
        </Suspense>
      )}
      {generating === "dungeon" && (
        <Suspense fallback={<p role="status">{text("working")}</p>}>
          <DungeonDialog
            initialName={typedName}
            onUse={createDungeon}
            onClose={() => setGenerating(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
