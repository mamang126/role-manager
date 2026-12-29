import { z } from "zod";

// Laboratorio F0-8. Mirror of apps/server/src/lab/messages.ts: keep both in sync.

export const LAB_MAP = { width: 4000, height: 3000 } as const;
export const LAB_TOKEN_COUNT = 40;

const TokenIdSchema = z
  .int()
  .min(0)
  .max(LAB_TOKEN_COUNT - 1);

export const LabMoveSchema = z.strictObject({
  type: z.literal("lab.move"),
  id: TokenIdSchema,
  x: z.number().min(0).max(LAB_MAP.width),
  y: z.number().min(0).max(LAB_MAP.height),
});

export const LabClockRequestSchema = z.strictObject({
  type: z.literal("lab.clock"),
  clientTime: z.number().finite(),
});

/** What a display receives: relayed moves and clock answers. */
export const LabServerMessageSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("lab.moved"),
    id: TokenIdSchema,
    x: z.number(),
    y: z.number(),
    serverTime: z.number(),
  }),
  z.strictObject({
    type: z.literal("lab.clock"),
    clientTime: z.number(),
    serverTime: z.number(),
  }),
]);

export type LabMove = z.infer<typeof LabMoveSchema>;
export type LabClockRequest = z.infer<typeof LabClockRequestSchema>;
export type LabServerMessage = z.infer<typeof LabServerMessageSchema>;

/** Parses a raw frame from the server. Returns null when invalid; never throws. */
export function parseLabServerMessage(raw: unknown): LabServerMessage | null {
  if (typeof raw !== "string") return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  const result = LabServerMessageSchema.safeParse(data);
  return result.success ? result.data : null;
}
