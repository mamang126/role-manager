import { z } from "zod";

/** Languages the content can carry. Texts are stored per language, never as one string. */
export const languageSchema = z.enum(["es"]);
export type Language = z.infer<typeof languageSchema>;

/** A text in one or more languages. At least Spanish, the language of the interface. */
export const localizedSchema = z
  .object({ es: z.string().min(1) })
  .catchall(z.string().min(1));
export type Localized = z.infer<typeof localizedSchema>;

/**
 * Stable English identifier in kebab case (`magic-missile`). Sheets store these, never
 * translated names, so renaming a translation never breaks a saved character.
 */
export const idSchema = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "id must be lowercase English kebab-case");

/** Reference to another entry: `<type>/<id>`, for example `condition/blinded`. */
export const refSchema = z
  .string()
  .regex(/^[a-z0-9-]+\/[a-z0-9]+(-[a-z0-9]+)*$/, "ref must look like type/id");
export type Ref = z.infer<typeof refSchema>;

/** Fields every entry of the manual has, whatever its type. */
export const entryBaseSchema = z.object({
  id: idSchema,
  name: localizedSchema,
  /** Page of the source document, to compare an entry with the original. */
  page: z.number().int().positive(),
  /** Entries this one mentions. They become tappable terms in the interface. */
  refs: z.array(refSchema).default([]),
});

export interface ContentEntry {
  type: string;
  id: string;
  refs: readonly string[];
}
