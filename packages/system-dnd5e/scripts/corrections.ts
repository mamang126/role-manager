import corrections from "../source/corrections.json";

export interface Correction {
  /** `type/id` of the entry. */
  entry: string;
  /** Dotted path of the field, for example `text.es`. */
  field: string;
  find: string;
  replace: string;
  /** Why the importer cannot get this right by itself. Required. */
  reason: string;
}

export const allCorrections = corrections as Correction[];

/**
 * Applies the manual corrections that belong to `entry` to a string field. A correction whose
 * `find` text is not there fails loudly: the source changed and the correction must be reviewed.
 */
export function applyCorrections(
  entry: string,
  field: string,
  value: string,
  list: readonly Correction[] = allCorrections,
): string {
  let result = value;
  for (const c of list) {
    if (c.entry !== entry || c.field !== field) continue;
    if (!c.reason.trim()) {
      throw new Error(`Correction for ${entry} ${field} has no reason`);
    }
    if (!result.includes(c.find)) {
      throw new Error(
        `Correction for ${entry} ${field} does not apply: «${c.find}» not found`,
      );
    }
    result = result.replace(c.find, c.replace);
  }
  return result;
}
