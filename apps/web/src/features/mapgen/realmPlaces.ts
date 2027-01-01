import type { MapPlace } from "@role-manager/protocol";
import { EXPORT_SCALE } from "./export";
import type { Realm } from "./generate";

/** The sites of a kingdom as the scene keeps them, over the image made of it. */
export const realmPlaces = (realm: Realm): MapPlace[] =>
  realm.sites.map((site, id) => ({
    id,
    kind: site.kind,
    name: site.name,
    x: Math.round(site.x * EXPORT_SCALE),
    y: Math.round(site.y * EXPORT_SCALE),
    seed: 1 + ((realm.seed * 31 + id * 7919) % 1_000_000),
    coast: site.coast,
    river: site.river,
  }));
