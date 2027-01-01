import type { SceneRecord } from "@role-manager/db";
import { MapPlacesSchema, type MapPlace } from "@role-manager/protocol";

/** The places marked on a stored scene. Only a game master is ever sent them. */
export function readPlaces(
  record: Pick<SceneRecord, "places">,
): MapPlace[] | null {
  if (record.places === null) return null;
  return MapPlacesSchema.parse(JSON.parse(record.places));
}
