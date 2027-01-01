import type { SceneCreateIntent } from "@role-manager/protocol";
import { lazy, Suspense, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMapgenText } from "../../i18n/mapgen";
import { GeneratorPicker } from "./GeneratorPicker";
import type { MapRequest } from "./mapPlaces";
import { uploadMap } from "./uploadMap";
import type { SceneActions } from "./useBoardConnection";

// Each generator is only loaded when it is opened.
const RealmDialog = lazy(() => import("../mapgen/MapGeneratorDialog"));
const TownDialog = lazy(() => import("../mapgen/town/TownGeneratorDialog"));
const DungeonDialog = lazy(
  () => import("../mapgen/dungeon/DungeonGeneratorDialog"),
);

/**
 * Neither a kingdom nor a town is played square by square, so their grid starts hidden; its
 * size still says how big a new token is, in pixels of the image.
 */
const GRID = { realm: 75, town: 48 };

type ImageSettings = Pick<
  SceneCreateIntent,
  "gridSize" | "gridVisible" | "places" | "parent"
>;

/** Uploads an image and creates a scene with it. Resolves to a message if it could not. */
export function useImageScene(roomId: string, create: SceneActions["create"]) {
  const { t } = useTranslation();
  const text = useMapgenText();
  return async (
    file: File,
    name: string,
    settings?: ImageSettings,
  ): Promise<string | null> => {
    const result = await uploadMap(roomId, file);
    if (!result.ok) return t(`board.map.errors.${result.error}`);
    const sent = create(name, { mapAssetId: result.assetId, ...settings });
    return sent ? null : text("uploadFailed");
  };
}

interface MapGenerationProps {
  roomId: string;
  request: MapRequest;
  create: SceneActions["create"];
  onClose(): void;
}

/**
 * The generator that was asked for, over the board. A dungeon is not an image: the scene
 * keeps the dungeon itself, so that it can be uncovered bit by bit.
 */
export function MapGeneration({
  roomId,
  request,
  create,
  onClose,
}: MapGenerationProps) {
  const text = useMapgenText();
  const createImage = useImageScene(roomId, create);
  const [chosen, setChosen] = useState(request.generator);
  const picked = useRef(false);
  const { parent, name: initialName } = request;

  /** The image of a generator, with the settings of its kind of map. */
  async function use(
    file: File,
    name: string,
    settings: ImageSettings,
  ): Promise<string | null> {
    const failure = await createImage(file, name, {
      ...settings,
      gridVisible: false,
      ...(parent ? { parent } : {}),
    });
    if (!failure) request.onCreated?.();
    return failure;
  }

  if (chosen === "pick") {
    return (
      <GeneratorPicker
        onPick={(choice) => {
          picked.current = true;
          setChosen(choice);
        }}
        // Picking also closes the list: that must not close the generator chosen.
        onClose={() => {
          if (!picked.current) onClose();
        }}
      />
    );
  }

  return (
    <Suspense fallback={<p role="status">{text("working")}</p>}>
      {chosen === "realm" && (
        <RealmDialog
          initialName={initialName}
          onUse={(file, name, places) =>
            use(file, name, { gridSize: GRID.realm, places })
          }
          onClose={onClose}
        />
      )}
      {chosen === "town" && (
        <TownDialog
          initialName={initialName}
          initialOptions={request.town}
          onUse={(file, name) => use(file, name, { gridSize: GRID.town })}
          onClose={onClose}
        />
      )}
      {chosen === "dungeon" && (
        <DungeonDialog
          initialName={initialName}
          initialOptions={request.dungeon}
          onUse={(dungeon) => {
            // Its squares are what the game is played on: the grid starts in sight.
            const sent = create(dungeon.name, {
              dungeon,
              gridVisible: true,
              ...(parent ? { parent } : {}),
            });
            if (!sent) return text("uploadFailed");
            request.onCreated?.();
            return null;
          }}
          onClose={onClose}
        />
      )}
    </Suspense>
  );
}
