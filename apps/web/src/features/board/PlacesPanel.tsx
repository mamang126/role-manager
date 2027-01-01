import type { MapPlace } from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { Map as MapIcon } from "lucide-react";
import { useLayoutText } from "../../i18n/boardLayout";
import { useMapgenText } from "../../i18n/mapgen";
import type { SceneListItem } from "./boardState";
import { groupPlaces } from "./layout";
import { placeRequest, sceneOfPlace, type MapRequest } from "./mapPlaces";

interface PlacesPanelProps {
  sceneId: string;
  places: MapPlace[];
  scenes: SceneListItem[];
  selected: number | null;
  /** The room has no space for another scene. */
  full: boolean;
  onSelect(placeId: number): void;
  onGenerate(request: MapRequest): void;
  onOpen(sceneId: string): void;
}

/**
 * The places of a kingdom map (D-85): choose one, here or on the map, and make its map or go
 * to the one it has. Only the game master has this.
 */
export function PlacesPanel({
  sceneId,
  places,
  scenes,
  selected,
  full,
  onSelect,
  onGenerate,
  onOpen,
}: PlacesPanelProps) {
  const text = useMapgenText();
  const l = useLayoutText();
  const place = places.find((p) => p.id === selected);
  const made = place && sceneOfPlace(scenes, sceneId, place.id);

  const makes = (kind: MapPlace["kind"]) =>
    kind === "capital" || kind === "city"
      ? "places.makeCity"
      : kind === "village"
        ? "places.makeTown"
        : "places.makeDungeon";

  return (
    <section aria-labelledby="places-title" className="flex flex-col gap-3">
      <h2 id="places-title" className="text-base font-semibold">
        {text("places.title")}
      </h2>
      <p className="text-sm text-muted-foreground">{text("places.help")}</p>

      {place && (
        <div
          data-testid="place-detail"
          className="flex flex-col gap-2 rounded-xl border-2 border-primary p-3"
        >
          <h3 className="text-lg font-semibold">{place.name}</h3>
          <p className="text-sm">
            {[
              text(`places.kind.${place.kind}`),
              place.river && text("places.river"),
              place.coast && text("places.coast"),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {made ? (
            <Button
              type="button"
              className="h-11"
              onClick={() => onOpen(made.id)}
            >
              {text("places.open", { name: made.name })}
            </Button>
          ) : (
            <Button
              type="button"
              className="h-11"
              disabled={full}
              onClick={() => onGenerate(placeRequest(sceneId, place))}
            >
              {text(makes(place.kind))}
            </Button>
          )}
          {!made && full && <p role="status">{text("places.full")}</p>}
        </div>
      )}

      <ul aria-label={text("places.list")} className="flex flex-col gap-3">
        {groupPlaces(places).map(({ group, places: inGroup }) => (
          <li key={group}>
            <h3 className="mb-1 text-sm font-semibold text-muted-foreground">
              {l(`side.${group}`)}
            </h3>
            <ul className="flex flex-col gap-1">
              {inGroup.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-current={item.id === selected ? "true" : undefined}
                    onClick={() => onSelect(item.id)}
                    className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      item.id === selected
                        ? "bg-secondary font-semibold"
                        : "hover:bg-secondary"
                    }`}
                  >
                    <span className="font-medium">{item.name}</span>
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <span>
                        {text(`places.kind.${item.kind}`)}
                        {sceneOfPlace(scenes, sceneId, item.id) &&
                          ` · ${text("places.hasMap")}`}
                      </span>
                      {sceneOfPlace(scenes, sceneId, item.id) && (
                        <MapIcon aria-hidden="true" className="size-4" />
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}
