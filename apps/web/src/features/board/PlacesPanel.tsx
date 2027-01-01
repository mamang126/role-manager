import type { MapPlace } from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { useMapgenText } from "../../i18n/mapgen";
import type { SceneListItem } from "./boardState";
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
  const place = places.find((p) => p.id === selected);
  const made = place && sceneOfPlace(scenes, sceneId, place.id);

  const makes = (kind: MapPlace["kind"]) =>
    kind === "capital" || kind === "city"
      ? "places.makeCity"
      : kind === "village"
        ? "places.makeTown"
        : "places.makeDungeon";

  return (
    <section
      aria-labelledby="places-title"
      className="flex flex-col gap-3 rounded-md border border-border p-3"
    >
      <h2 id="places-title" className="text-lg font-semibold">
        {text("places.title")}
      </h2>
      <p className="text-sm text-muted-foreground">{text("places.help")}</p>

      {place && (
        <div
          data-testid="place-detail"
          className="flex flex-col gap-2 rounded-md border-2 border-primary p-3"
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
            <Button type="button" onClick={() => onOpen(made.id)}>
              {text("places.open", { name: made.name })}
            </Button>
          ) : (
            <Button
              type="button"
              disabled={full}
              onClick={() => onGenerate(placeRequest(sceneId, place))}
            >
              {text(makes(place.kind))}
            </Button>
          )}
          {!made && full && <p role="status">{text("places.full")}</p>}
        </div>
      )}

      <ul aria-label={text("places.list")} className="flex flex-col gap-1">
        {places.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              aria-current={item.id === selected ? "true" : undefined}
              onClick={() => onSelect(item.id)}
              className={`flex w-full flex-wrap items-baseline justify-between gap-x-2 rounded-md border px-3 py-2 text-left hover:bg-muted ${
                item.id === selected
                  ? "border-2 border-foreground"
                  : "border-border"
              }`}
            >
              <span className="font-medium">{item.name}</span>
              <span className="text-sm text-muted-foreground">
                {text(`places.kind.${item.kind}`)}
                {sceneOfPlace(scenes, sceneId, item.id) &&
                  ` · ${text("places.hasMap")}`}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
