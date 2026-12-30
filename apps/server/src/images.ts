/**
 * Image validation and cleaning for uploads (F4-5). Everything here works on bytes the
 * client sent, so nothing is trusted: not the name, not the MIME type, not the header.
 *
 * - The format is found from the first bytes (PNG, JPEG, WebP, GIF). SVG and anything else
 *   is refused.
 * - The size is read from the file header and checked BEFORE any pixel is decoded, so a
 *   small file that claims a huge canvas costs nothing.
 * - PNG, JPEG and WebP are decoded and encoded again with `Bun.Image` in the same format,
 *   which drops EXIF, XMP and text chunks. `Bun.Image` cannot write GIF: a GIF is cleaned
 *   block by block instead, keeping every frame and the loop.
 */

export const IMAGE_LIMITS = {
  /** Size of the uploaded file. */
  maxBytes: 10 * 1024 * 1024,
  /** Width and height. */
  maxSide: 4000,
  /** Total pixels (4000 x 4000). */
  maxPixels: 16_000_000,
  /** Frames of a GIF. */
  maxGifFrames: 300,
  /** Pixels of a GIF summed over its frames: what a browser decodes to play it. */
  maxGifTotalPixels: 100_000_000,
} as const;

export type ImageMime = "image/png" | "image/jpeg" | "image/webp" | "image/gif";

export type ImageFailure =
  | "unsupported_format"
  | "too_large_file"
  | "too_large_dimensions"
  | "too_many_frames"
  | "corrupt";

export class ImageError extends Error {
  constructor(readonly reason: ImageFailure) {
    super(reason);
  }
}

export interface CleanImage {
  bytes: Uint8Array;
  mimeType: ImageMime;
  extension: "png" | "jpg" | "webp" | "gif";
  width: number;
  height: number;
}

interface Header {
  mimeType: ImageMime;
  width: number;
  height: number;
}

const ascii = (b: Uint8Array, at: number, text: string): boolean =>
  b.length >= at + text.length &&
  [...text].every((ch, i) => b[at + i] === ch.charCodeAt(0));

const u16be = (b: Uint8Array, at: number) => (b[at]! << 8) | b[at + 1]!;
const u16le = (b: Uint8Array, at: number) => b[at]! | (b[at + 1]! << 8);
const u24le = (b: Uint8Array, at: number) =>
  b[at]! | (b[at + 1]! << 8) | (b[at + 2]! << 16);
const u32be = (b: Uint8Array, at: number) =>
  ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0;

/** Reads format and size from the first bytes only. Throws `ImageError` if it is not one of ours. */
export function readHeader(b: Uint8Array): Header {
  if (
    b.length >= 8 &&
    b[0] === 0x89 &&
    ascii(b, 1, "PNG") &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a
  ) {
    if (b.length < 24 || !ascii(b, 12, "IHDR")) throw new ImageError("corrupt");
    return { mimeType: "image/png", width: u32be(b, 16), height: u32be(b, 20) };
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return { mimeType: "image/jpeg", ...jpegSize(b) };
  }
  if (b.length >= 12 && ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP")) {
    return { mimeType: "image/webp", ...webpSize(b) };
  }
  if (ascii(b, 0, "GIF87a") || ascii(b, 0, "GIF89a")) {
    if (b.length < 13) throw new ImageError("corrupt");
    return { mimeType: "image/gif", width: u16le(b, 6), height: u16le(b, 8) };
  }
  throw new ImageError("unsupported_format");
}

function jpegSize(b: Uint8Array): { width: number; height: number } {
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) throw new ImageError("corrupt");
    const marker = b[i + 1]!;
    if (marker === 0xff) {
      i += 1; // padding
      continue;
    }
    if (
      marker === 0xd8 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      i += 2; // markers without a length
      continue;
    }
    const length = u16be(b, i + 2);
    const isFrame =
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc;
    if (isFrame) {
      if (i + 9 > b.length) throw new ImageError("corrupt");
      return { height: u16be(b, i + 5), width: u16be(b, i + 7) };
    }
    if (length < 2) throw new ImageError("corrupt");
    i += 2 + length;
  }
  throw new ImageError("corrupt");
}

function webpSize(b: Uint8Array): { width: number; height: number } {
  if (b.length < 30) throw new ImageError("corrupt");
  if (ascii(b, 12, "VP8X")) {
    return { width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 };
  }
  if (ascii(b, 12, "VP8L")) {
    if (b[20] !== 0x2f) throw new ImageError("corrupt");
    const bits =
      (b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24)) >>> 0;
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (ascii(b, 12, "VP8 ")) {
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) {
      throw new ImageError("corrupt");
    }
    return { width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff };
  }
  throw new ImageError("corrupt");
}

function checkDimensions({ width, height }: { width: number; height: number }) {
  if (width < 1 || height < 1) throw new ImageError("corrupt");
  if (
    width > IMAGE_LIMITS.maxSide ||
    height > IMAGE_LIMITS.maxSide ||
    width * height > IMAGE_LIMITS.maxPixels
  ) {
    throw new ImageError("too_large_dimensions");
  }
}

const EXTENSION = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
} as const;

/** Validates and cleans an upload. Throws `ImageError`. */
export async function cleanImage(input: Uint8Array): Promise<CleanImage> {
  if (input.length > IMAGE_LIMITS.maxBytes) {
    throw new ImageError("too_large_file");
  }
  const header = readHeader(input);
  checkDimensions(header);

  if (header.mimeType === "image/gif") {
    const { bytes, frames, pixels } = sanitizeGif(input);
    if (frames > IMAGE_LIMITS.maxGifFrames) {
      throw new ImageError("too_many_frames");
    }
    if (pixels > IMAGE_LIMITS.maxGifTotalPixels) {
      throw new ImageError("too_large_dimensions");
    }
    return {
      bytes,
      mimeType: "image/gif",
      extension: "gif",
      width: header.width,
      height: header.height,
    };
  }

  let out: Uint8Array;
  try {
    const image = new Bun.Image(input, {
      maxPixels: IMAGE_LIMITS.maxPixels,
      // A photo is turned upright now, because the EXIF flag that said so is dropped.
      autoOrient: true,
    });
    if (header.mimeType === "image/png") image.png();
    else if (header.mimeType === "image/jpeg") image.jpeg({ quality: 90 });
    else image.webp({ quality: 90 });
    out = await image.bytes();
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "ERR_IMAGE_TOO_MANY_PIXELS") {
      throw new ImageError("too_large_dimensions");
    }
    throw new ImageError("corrupt");
  }
  // The size of what we store comes from the cleaned file (the orientation may have turned it).
  const final = readHeader(out);
  checkDimensions(final);
  return {
    bytes: out,
    mimeType: header.mimeType,
    extension: EXTENSION[header.mimeType],
    width: final.width,
    height: final.height,
  };
}

/**
 * Walks a GIF block by block and writes it again without comments, text and unknown
 * application extensions. Keeps the palette, graphic controls (timing, transparency),
 * every frame and the `NETSCAPE2.0` loop. Throws `corrupt` on any structure error.
 */
export function sanitizeGif(b: Uint8Array): {
  bytes: Uint8Array;
  frames: number;
  /** Sum of the real area of every frame. */
  pixels: number;
} {
  const parts: Uint8Array[] = [];
  const fail = (): never => {
    throw new ImageError("corrupt");
  };
  const need = (at: number, n: number) => {
    if (at + n > b.length) fail();
  };
  const keep = (from: number, to: number) => parts.push(b.subarray(from, to));
  /** Position after a run of sub-blocks (ending in a zero-length one). */
  const skipSubBlocks = (from: number): number => {
    let i = from;
    for (;;) {
      need(i, 1);
      const size = b[i]!;
      i += 1;
      if (size === 0) return i;
      need(i, size);
      i += size;
    }
  };

  need(0, 13);
  const flags = b[10]!;
  let i = 13;
  if (flags & 0x80) {
    const table = 3 * 2 ** ((flags & 7) + 1);
    need(i, table);
    i += table;
  }
  keep(0, i);

  const canvasW = u16le(b, 6);
  const canvasH = u16le(b, 8);
  let pixels = 0;
  let frames = 0;
  for (;;) {
    need(i, 1);
    const introducer = b[i]!;
    if (introducer === 0x3b) {
      if (frames === 0) fail();
      parts.push(Uint8Array.of(0x3b));
      break;
    }
    if (introducer === 0x21) {
      need(i, 2);
      const label = b[i + 1]!;
      const start = i;
      if (label === 0xf9) {
        // Graphic control: exactly 4 bytes of data, then the terminator.
        need(i, 8);
        if (b[i + 2] !== 4 || b[i + 7] !== 0) fail();
        i += 8;
        keep(start, i);
      } else if (label === 0xff) {
        need(i, 3);
        const size = b[i + 2]!;
        need(i, 3 + size);
        const isLoop = size === 11 && ascii(b, i + 3, "NETSCAPE2.0");
        // First sub-block after the 11-byte identifier: `03 01 LO HI` for the loop count.
        const sub = i + 14;
        const loopCount =
          isLoop && sub + 4 <= b.length && b[sub] === 3 && b[sub + 1] === 1
            ? u16le(b, sub + 2)
            : undefined;
        i = skipSubBlocks(i + 2);
        // The loop block is written again from fixed bytes: nothing else that came with it
        // (extra sub-blocks, hidden data) survives.
        if (loopCount !== undefined) {
          parts.push(
            Uint8Array.of(
              0x21,
              0xff,
              11,
              ...[..."NETSCAPE2.0"].map((ch) => ch.charCodeAt(0)),
              3,
              1,
              loopCount & 0xff,
              loopCount >> 8,
              0,
            ),
          );
        }
      } else {
        // Comment (0xFE), plain text (0x01) and anything else: dropped.
        i = skipSubBlocks(i + 2);
      }
      continue;
    }
    if (introducer === 0x2c) {
      need(i, 10);
      const start = i;
      const left = u16le(b, i + 1);
      const top = u16le(b, i + 3);
      const w = u16le(b, i + 5);
      const h = u16le(b, i + 7);
      // A frame must fit inside the canvas of the logical screen descriptor.
      if (w < 1 || h < 1 || left + w > canvasW || top + h > canvasH) {
        throw new ImageError(
          w > canvasW || h > canvasH ? "too_large_dimensions" : "corrupt",
        );
      }
      pixels += w * h;
      const local = b[i + 9]!;
      i += 10;
      if (local & 0x80) {
        const table = 3 * 2 ** ((local & 7) + 1);
        need(i, table);
        i += table;
      }
      need(i, 1);
      i += 1; // LZW minimum code size
      i = skipSubBlocks(i);
      keep(start, i);
      frames += 1;
      if (frames > IMAGE_LIMITS.maxGifFrames)
        throw new ImageError("too_many_frames");
      continue;
    }
    fail();
  }

  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    bytes.set(p, at);
    at += p.length;
  }
  return { bytes, frames, pixels };
}
