import type { MapPlace } from "@role-manager/protocol";
import { Map as MapIcon } from "lucide-react";
import { useLayoutText } from "../../i18n/boardLayout";
import { useMapgenText } from "../../i18n/mapgen";
import type { SceneListItem } from "./boardState";
import { groupPlaces } from "./layout";
import { sceneOfPlace } from "./mapPlaces";

interface PlacesPanelProps {
  sceneId: string;
  places: MapPlace[];
  scenes: SceneListItem[];
  selected: number | null;
  onSelect(placeId: number): void;
}

/**
 * The places of a kingdom map (D-85), by group: choose one, here or on the map. Its card, with
 * the button to go to its map or make it, is on the map next to its marker (R-4). Only the
 * game master has this.
 */
export function PlacesPanel({
  sceneId,
  places,
  scenes,
  selected,
  onSelect,
}: PlacesPanelProps) {
  const text = useMapgenText();
  const l = useLayoutText();

  return (
    <section aria-labelledby="places-title" className="flex flex-col gap-3">
      <h2 id="places-title" className="text-base font-semibold">
        {text("places.title")}
      </h2>
      <p className="text-sm text-muted-foreground">{text("places.help")}</p>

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
