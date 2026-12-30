/** Keys of `board.map.errors` that an upload can end in. */
export type UploadErrorKey =
  | "too_large_file"
  | "too_large_dimensions"
  | "too_many_frames"
  | "unsupported_format"
  | "corrupt"
  | "forbidden"
  | "network"
  | "generic";

/** The same limit as the server (F4-5): a bigger file is refused before it is sent. */
export const MAX_MAP_BYTES = 10 * 1024 * 1024;
/** What the file picker offers. SVG is not an image the server accepts. */
export const MAP_ACCEPT = "image/png,image/jpeg,image/webp,image/gif";

const KNOWN: readonly UploadErrorKey[] = [
  "too_large_file",
  "too_large_dimensions",
  "too_many_frames",
  "unsupported_format",
  "corrupt",
  "forbidden",
];

/**
 * Which message to show for a failed upload. The server's reason wins; without one, the
 * status decides. A 404 (a room that is not ours) is not told apart from any other failure.
 */
export function uploadErrorKey(status: number, body: unknown): UploadErrorKey {
  const reason =
    typeof body === "object" && body !== null && "error" in body
      ? (body as { error: unknown }).error
      : undefined;
  const known = KNOWN.find((key) => key === reason);
  if (known) return known;
  if (status === 413) return "too_large_file";
  if (status === 415) return "unsupported_format";
  if (status === 403) return "forbidden";
  return "generic";
}

export type UploadResult =
  { ok: true; assetId: string } | { ok: false; error: UploadErrorKey };

/**
 * What an image is for. A `portrait` belongs to a character; a `token` image is for a token
 * that is not a character. Both are put on the token afterwards, by the board socket.
 */
export type ImageKind =
  | { kind: "map" }
  | { kind: "token" }
  | { kind: "portrait"; characterId: string };

/** Sends a map image to the room. The scene is changed afterwards, by the board socket. */
export function uploadMap(roomId: string, file: File): Promise<UploadResult> {
  return uploadImage(roomId, file, { kind: "map" });
}

/** Sends an image to the room; the server checks it and says who may upload what. */
export async function uploadImage(
  roomId: string,
  file: File,
  what: ImageKind,
): Promise<UploadResult> {
  if (file.size > MAX_MAP_BYTES) return { ok: false, error: "too_large_file" };
  const form = new FormData();
  form.set("kind", what.kind);
  if (what.kind === "portrait") form.set("characterId", what.characterId);
  form.set("file", file);
  let response: Response;
  try {
    response = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/assets`, {
      method: "POST",
      body: form,
      credentials: "same-origin",
    });
  } catch {
    return { ok: false, error: "network" };
  }
  const body: unknown = await response.json().catch(() => undefined);
  if (
    response.ok &&
    typeof body === "object" &&
    body !== null &&
    "id" in body
  ) {
    const { id } = body as { id: unknown };
    if (typeof id === "string") return { ok: true, assetId: id };
  }
  return { ok: false, error: uploadErrorKey(response.status, body) };
}
