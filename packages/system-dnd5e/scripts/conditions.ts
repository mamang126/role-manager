import type { Condition } from "../src/schemas";
import { applyCorrections } from "./corrections";
import type { GlossaryEntry } from "./glossary";

/**
 * Stable English IDs of the conditions, keyed by the Spanish heading of the glossary.
 * The SRD does not print IDs; these are the names the English SRD uses for the same entries.
 */
export const CONDITION_IDS: Record<string, string> = {
  Agarrado: "grappled",
  Apresado: "restrained",
  Asustado: "frightened",
  Aturdido: "stunned",
  Cansancio: "exhaustion",
  Cegado: "blinded",
  Derribado: "prone",
  Ensordecido: "deafened",
  Envenenado: "poisoned",
  Hechizado: "charmed",
  Incapacitado: "incapacitated",
  Inconsciente: "unconscious",
  Invisible: "invisible",
  Paralizado: "paralyzed",
  Petrificado: "petrified",
};

/** Names of the conditions as the «Estado» entry lists them, in the PDF's order. */
export function listedConditions(entries: readonly GlossaryEntry[]): string[] {
  const estado = entries.find((e) => e.heading === "Estado" && !e.tag);
  // The list is printed in rows of five names: paragraphs made only of capitalised words.
  const rows = (estado?.paragraphs ?? []).filter((p) =>
    p.split(/\s+/).every((w) => /^\p{Lu}\p{Ll}+$/u.test(w)),
  );
  if (rows.length === 0) {
    throw new Error("The «Estado» entry no longer lists the conditions");
  }
  return rows.flatMap((row) => row.split(/\s+/));
}

/** Matches a mention of another condition in the text, to link it. */
export function mentionPattern(name: string): RegExp {
  if (name === "Cansancio") return /\b(nivel(es)? de )?cansancio\b/i;
  const stem = name.endsWith("o")
    ? `${name.slice(0, -1).toLowerCase()}[oa]s?`
    : name.toLowerCase();
  // «estado de incapacitado», «los estados de derribado e incapacitado».
  return new RegExp(`estados?\\s[^.]{0,40}\\b${stem}\\b`, "i");
}

export interface ConditionImport {
  conditions: Condition[];
  /** Things the importer saw but did not know what to do with. Empty means a clean run. */
  problems: string[];
}

export function importConditions(
  entries: readonly GlossaryEntry[],
): ConditionImport {
  const problems: string[] = [];
  const listed = listedConditions(entries);
  const found = entries.filter((e) => e.tag === "estado");

  for (const name of listed) {
    if (!found.some((e) => e.heading === name)) {
      problems.push(
        `Listed in «Estado» but no «${name} [estado]» entry: ${name}`,
      );
    }
    if (!(name in CONDITION_IDS))
      problems.push(`No ID known for condition ${name}`);
  }
  for (const entry of found) {
    if (!listed.includes(entry.heading)) {
      problems.push(`«${entry.heading} [estado]» is not listed in «Estado»`);
    }
  }

  const conditions: Condition[] = [];
  for (const entry of found) {
    const id = CONDITION_IDS[entry.heading];
    if (!id) continue;
    const key = `condition/${id}`;
    const text = applyCorrections(
      key,
      "text.es",
      entry.paragraphs.join("\n\n"),
    );
    const refs = new Set<string>();
    for (const other of listed) {
      const otherId = CONDITION_IDS[other];
      if (!otherId || otherId === id) continue;
      if (mentionPattern(other).test(text)) refs.add(`condition/${otherId}`);
    }
    conditions.push({
      type: "condition",
      id,
      name: { es: entry.heading },
      page: entry.page,
      refs: [...refs].sort(),
      text: { es: text },
    });
  }
  conditions.sort((a, b) => a.name.es.localeCompare(b.name.es, "es"));
  return { conditions, problems };
}
