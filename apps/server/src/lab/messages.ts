import { z } from "zod";

// Laboratorio F0-8. Mirror of apps/web/src/features/lab/messages.ts: keep both in sync.
// Not part of packages/protocol and not registered in messageSchemas, so /ws never accepts them.

export const LAB_MAP = { width: 4000, height: 3000 } as const;
export const LAB_TOKEN_COUNT = 40;

const TokenIdSchema = z
  .int()
  .min(0)
  .max(LAB_TOKEN_COUNT - 1);

/** Board -> server: a token moved to a new position. */
export const LabMoveSchema = z.strictObject({
  type: z.literal("lab.move"),
  id: TokenIdSchema,
  x: z.number().min(0).max(LAB_MAP.width),
  y: z.number().min(0).max(LAB_MAP.height),
});

/** Display -> server: clock probe. `clientTime` is echoed back unchanged. */
export const LabClockRequestSchema = z.strictObject({
  type: z.literal("lab.clock"),
  clientTime: z.number().finite(),
});

export const LabIncomingSchema = z.discriminatedUnion("type", [
  LabMoveSchema,
  LabClockRequestSchema,
]);

/** Server -> clients: relayed move, stamped with the server clock on receipt. */
export const LabMovedSchema = z.strictObject({
  type: z.literal("lab.moved"),
  id: TokenIdSchema,
  x: z.number(),
  y: z.number(),
  serverTime: z.number(),
});

/** Server -> requester: clock answer. */
export const LabClockReplySchema = z.strictObject({
  type: z.literal("lab.clock"),
  clientTime: z.number(),
  serverTime: z.number(),
});

export type LabMove = z.infer<typeof LabMoveSchema>;
export type LabIncoming = z.infer<typeof LabIncomingSchema>;
export type LabMoved = z.infer<typeof LabMovedSchema>;
export type LabClockReply = z.infer<typeof LabClockReplySchema>;

/** Parses a raw text frame from a lab client. Returns null when invalid; never throws. */
export function parseLabIncoming(raw: string): LabIncoming | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  const result = LabIncomingSchema.safeParse(data);
  return result.success ? result.data : null;
}
