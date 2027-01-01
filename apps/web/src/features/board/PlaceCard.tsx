import type { MapPlace } from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { X } from "lucide-react";
import type { RefObject } from "react";
import { useMapgenText } from "../../i18n/mapgen";
import { AnchoredCard } from "./AnchoredCard";
import type { SceneListItem } from "./boardState";
import type { BoardViewControls } from "./BoardCanvas";
import { PLACE_RADIUS, placeRequest, sceneOfPlace } from "./mapPlaces";
import type { MapRequest } from "./mapPlaces";

export const PLACE_CARD_ID = "place-card";

const makes = (kind: MapPlace["kind"]) =>
  kind === "capital" || kind === "city"
    ? "places.makeCity"
    : kind === "village"
      ? "places.makeTown"
      : "places.makeDungeon";

/**
 * The card of a place of a kingdom (R-4 and D-85), next to its marker: what it is and one
 * button, to go to its map if it has one or to make it if not.
 */
export function PlaceCard({
  sceneId,
  place,
  scenes,
  full,
  controls,
  onGenerate,
  onOpen,
  onClose,
}: {
  sceneId: string;
  place: MapPlace;
  scenes: SceneListItem[];
  /** The room has no space for another scene. */
  full: boolean;
  controls: RefObject<BoardViewControls | null>;
  onGenerate(request: MapRequest): void;
  onOpen(sceneId: string): void;
  onClose(): void;
}) {
  const text = useMapgenText();
  const made = sceneOfPlace(scenes, sceneId, place.id);
  return (
    <AnchoredCard
      id={PLACE_CARD_ID}
      label={text("places.cardLabel", { name: place.name })}
      anchor={{
        x: place.x - PLACE_RADIUS,
        y: place.y - PLACE_RADIUS,
        width: PLACE_RADIUS * 2,
        height: PLACE_RADIUS * 2,
      }}
      controls={controls}
      order={["below", "above", "right", "left"]}
      onEscape={onClose}
      testId="place-detail"
    >
      <div className="flex items-start gap-1 pl-1">
        <div className="min-w-0 flex-1 py-1">
          <h3 className="truncate text-base font-semibold">{place.name}</h3>
          <p className="text-sm text-muted-foreground">
            {[
              text(`places.kind.${place.kind}`),
              place.river && text("places.river"),
              place.coast && text("places.coast"),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <button
          type="button"
          aria-label={text("places.close")}
          title={text("places.close")}
          onClick={onClose}
          className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
      {made ? (
        <Button
          type="button"
          className="h-11 w-full"
          onClick={() => onOpen(made.id)}
        >
          {text("places.open", { name: made.name })}
        </Button>
      ) : (
        <Button
          type="button"
          className="h-11 w-full"
          disabled={full}
          onClick={() => onGenerate(placeRequest(sceneId, place))}
        >
          {text(makes(place.kind))}
        </Button>
      )}
      {!made && full && (
        <p role="status" className="mt-1 px-1 text-sm">
          {text("places.full")}
        </p>
      )}
    </AnchoredCard>
  );
}
