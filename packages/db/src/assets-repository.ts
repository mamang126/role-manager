import { desc, eq } from "drizzle-orm";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { z } from "zod";
import * as schema from "./schema";
import { asset } from "./schema";

export const ASSET_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
] as const;

const newAssetSchema = z.object({
  roomId: z.string().min(1),
  mimeType: z.enum(ASSET_MIME_TYPES),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  sizeBytes: z.number().int().positive(),
  /** Relative to the data folder; never the content. */
  path: z
    .string()
    .min(1)
    .max(300)
    .refine(
      (p) =>
        !p.startsWith("/") &&
        !p.startsWith("\\") &&
        !/^[a-zA-Z]:/.test(p) &&
        !p.split(/[\\/]/).includes(".."),
      "The path must be relative and stay inside the data folder",
    ),
  uploadedBy: z.string().min(1),
});

export type NewAsset = z.input<typeof newAssetSchema>;
export type AssetRecord = typeof asset.$inferSelect;

export interface AssetsRepository {
  create(input: NewAsset): Promise<AssetRecord>;
  get(id: string): Promise<AssetRecord | undefined>;
  /** Newest first. */
  listByRoom(roomId: string): Promise<AssetRecord[]>;
  delete(id: string): Promise<boolean>;
}

type Db = BunSQLiteDatabase<typeof schema>;

export function createAssetsRepository(db: Db): AssetsRepository {
  return {
    async create(input) {
      const row: AssetRecord = {
        id: crypto.randomUUID(),
        ...newAssetSchema.parse(input),
        createdAt: Date.now(),
      };
      db.insert(asset).values(row).run();
      return row;
    },
    async get(id) {
      return db.select().from(asset).where(eq(asset.id, id)).get();
    },
    async listByRoom(roomId) {
      return db
        .select()
        .from(asset)
        .where(eq(asset.roomId, roomId))
        .orderBy(desc(asset.createdAt))
        .all();
    },
    async delete(id) {
      return (
        db
          .delete(asset)
          .where(eq(asset.id, id))
          .returning({ id: asset.id })
          .all().length > 0
      );
    },
  };
}
