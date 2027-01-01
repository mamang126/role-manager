import { z } from "zod";

/*
 * The places of a kingdom map: where its towns, ruins and caves are, so that each one can
 * get a map of its own (D-85). Only the game master ever gets them.
 */

export const MAP_PLACE_KINDS = [
  "capital",
  "city",
  "village",
  "ruins",
  "tower",
  "cave",
] as const;
export type MapPlaceKind = (typeof MAP_PLACE_KINDS)[number];

/** Most places one scene can keep. */
export const BOARD_MAX_PLACES = 100;

export const MapPlaceIdSchema = z.number().int().min(0).max(9999);

const coordinate = z.number().finite().min(0).max(1_000_000);

export const MapPlaceSchema = z.strictObject({
  id: MapPlaceIdSchema,
  kind: z.enum(MAP_PLACE_KINDS),
  name: z.string().trim().min(1).max(100),
  /** In map units, over the image of the scene. */
  x: coordinate,
  y: coordinate,
  /** What its generator starts with, so it offers the same map every time. */
  seed: z.number().int().min(0).max(2_147_483_647),
  coast: z.boolean(),
  river: z.boolean(),
});
export type MapPlace = z.infer<typeof MapPlaceSchema>;

export const MapPlacesSchema = z
  .array(MapPlaceSchema)
  .max(BOARD_MAX_PLACES)
  .refine(
    (places) => new Set(places.map((p) => p.id)).size === places.length,
    "Place ids must be unique",
  );
