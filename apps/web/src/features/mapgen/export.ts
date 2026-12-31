import { HEIGHT, WIDTH, type Realm } from "./generate";
import { renderRealm, type RenderOptions } from "./render";

/** Sharper than the preview, for a TV; within the server's limits of side and pixels. */
export const EXPORT_SCALE = 1.5;

/** A map drawn in `WIDTH` x `HEIGHT` units, as an image ready to upload. */
export function mapImage(
  name: string,
  draw: (ctx: CanvasRenderingContext2D) => void,
): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH * EXPORT_SCALE;
  canvas.height = HEIGHT * EXPORT_SCALE;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(EXPORT_SCALE, EXPORT_SCALE);
  draw(ctx);
  return new Promise((resolve, reject) => {
    // A browser that cannot write WebP gives a PNG; the server accepts both.
    canvas.toBlob(
      (blob) => {
        if (!blob) return reject(new Error("The map could not be encoded"));
        const extension = blob.type === "image/webp" ? "webp" : "png";
        resolve(new File([blob], `${name}.${extension}`, { type: blob.type }));
      },
      "image/webp",
      0.95,
    );
  });
}

export const exportRealm = (realm: Realm, options: RenderOptions) =>
  mapImage("reino", (ctx) => renderRealm(ctx, realm, options));
