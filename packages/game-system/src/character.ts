/*
 * What a system must provide about characters. The data is a JSON document that only the
 * system understands: the rest of the application stores it with its `schemaVersion` and
 * asks the system to read it. Derived values are computed on demand and never stored.
 */

/** One addend of a derived number: its value and where it comes from. */
export interface Part {
  value: number;
  /** Stable key the interface translates: `base`, `ability:dex`, `proficiency`, `entry`… */
  source: string;
  /** Manual entry that grants it, as `type/id`, so it can be read. */
  ref?: string;
  /** Name of that entry, already localized. */
  name?: string;
}

/** A derived number and its addends. `total` is always the sum of the parts. */
export interface Breakdown {
  total: number;
  parts: Part[];
}

export function breakdown(...parts: (Part | undefined | false)[]): Breakdown {
  const kept = parts.filter((p): p is Part => Boolean(p));
  return { total: kept.reduce((sum, p) => sum + p.value, 0), parts: kept };
}

export interface CharacterModel<Data> {
  systemId: string;
  /** Version of the data this release writes. */
  schemaVersion: number;
  /**
   * Reads stored data written with `version`, migrating it to the current shape. Throws if
   * the version is unknown or the result is not valid.
   */
  read(data: unknown, version: number): Data;
}
