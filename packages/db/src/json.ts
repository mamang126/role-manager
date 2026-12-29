import { z } from "zod";

/** Any JSON value. Used to validate what is written to and read from the database. */
export const jsonValueSchema = z.json();

export type JsonValue = z.infer<typeof jsonValueSchema>;
