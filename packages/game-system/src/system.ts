import type { ContentEntry } from "./content";
import type { Language } from "./content";

/** What a system must show to comply with the license of its content. */
export interface SystemLicense {
  /** SPDX identifier, for example `CC-BY-4.0`. */
  spdx: string;
  /** Exact attribution text the license requires. */
  attribution: string;
  /** Full legal notice of the source document, copied verbatim. */
  notice: string;
  sourceUrl: string;
}

/**
 * Minimum contract of a game system in phase 2: who it is, its content and its license.
 * Characters, the creation assistant and rolls are added in phase 3.
 */
export interface GameSystem {
  /** Stable ID of the system (`dnd5e`). */
  id: string;
  /** Version of the rules content (`5.2.1`). */
  version: string;
  languages: readonly Language[];
  license: SystemLicense;
  /** Every entry of the manual, already validated. */
  entries: readonly ContentEntry[];
}
