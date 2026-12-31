import { canCharacter, can, tokenInSight } from "@role-manager/core";
import {
  hashToken,
  type AssetRecord,
  type AssetsRepository,
  type CharactersRepository,
  type DisplaysRepository,
  type RoomsRepository,
  type ScenesRepository,
  type UsersRepository,
} from "@role-manager/db";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { getCookie } from "hono/cookie";
import { mkdir, unlink } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { Auth } from "../auth";
import { FORM_OVERHEAD_BYTES } from "../config";
import { cleanImage, IMAGE_LIMITS, ImageError } from "../images";
import { currentUser, userActor, type Env } from "../http";
import { readDungeon } from "../dungeon-record";

export interface AssetDeps {
  auth: Auth;
  users: UsersRepository;
  rooms: RoomsRepository;
  characters: CharactersRepository;
  scenes: ScenesRepository;
  displays: DisplaysRepository;
  assets: AssetsRepository;
  /** Folder that holds the database; files go in `assets/` inside it. */
  dataDir: string;
  displayCookie: string;
}

/** What the multipart framing adds to the file itself. */
const notFound = { error: "not_found" } as const;
const forbidden = { error: "forbidden" } as const;
const invalid = { error: "invalid_request" } as const;
/** Browsers may keep a private copy for five minutes: a scene taken off the table stays hidden soon. */
const CACHE_CONTROL = "private, max-age=300";

const FAILURE_STATUS = {
  unsupported_format: 415,
  too_large_file: 413,
  too_large_dimensions: 413,
  too_many_frames: 413,
  corrupt: 400,
} as const;

/** Upload: `POST /api/rooms/:roomId/assets`. */
export function roomAssetRoutes(deps: AssetDeps) {
  const app = new Hono<Env>();
  app.post(
    "/:roomId/assets",
    // The framework counts the bytes as they arrive and refuses past the limit, with or
    // without `Content-Length`, before anything is buffered.
    bodyLimit({
      maxSize: IMAGE_LIMITS.maxBytes + FORM_OVERHEAD_BYTES,
      onError: (c) => c.json({ error: "too_large_file" }, 413),
    }),
    async (c) => {
      const user = await currentUser(deps.auth, deps.users, c.req.raw.headers);
      if (!user) return c.json({ error: "unauthorized" }, 401);
      const roomId = c.req.param("roomId");
      const room = await deps.rooms.get(roomId);
      const role = room
        ? await deps.rooms.getMemberRole(room.id, user.id)
        : undefined;
      if (!room || !role) return c.json(notFound, 404);
      const actor = userActor(user);

      let form: FormData;
      try {
        form = await c.req.formData();
      } catch {
        return c.json(invalid, 400);
      }
      const file = form.get("file");
      const kind = form.get("kind");
      if (!(file instanceof File) || typeof kind !== "string") {
        return c.json(invalid, 400);
      }

      if (kind === "map" || kind === "token") {
        if (
          !can(actor, "room.board.edit", { roomId: room.id, memberRole: role })
        ) {
          return c.json(forbidden, 403);
        }
      } else if (kind === "portrait") {
        const characterId = form.get("characterId");
        if (typeof characterId !== "string") return c.json(invalid, 400);
        const character = await deps.characters.get(characterId);
        // A character that is not in this room does not exist as far as this room knows.
        if (!character || character.roomId !== room.id) {
          return c.json(notFound, 404);
        }
        const mayEdit =
          can(actor, "room.board.edit", {
            roomId: room.id,
            memberRole: role,
          }) ||
          canCharacter(actor, "edit", {
            ownerId: character.ownerId,
            memberRole: role,
          });
        if (!mayEdit) return c.json(forbidden, 403);
      } else {
        return c.json(invalid, 400);
      }

      // The size the client declares is not trusted: the bytes are counted.
      if (file.size > IMAGE_LIMITS.maxBytes) {
        return c.json({ error: "too_large_file" }, 413);
      }
      let clean;
      try {
        clean = await cleanImage(new Uint8Array(await file.arrayBuffer()));
      } catch (error) {
        if (error instanceof ImageError) {
          return c.json({ error: error.reason }, FAILURE_STATUS[error.reason]);
        }
        throw error;
      }

      // The name is ours: a random UUID. Nothing the client sent reaches the file system.
      const path = `assets/${crypto.randomUUID()}.${clean.extension}`;
      const target = join(deps.dataDir, path);
      await mkdir(dirname(target), { recursive: true });
      // Order: write the file, then register it. If registering fails we delete the file. If
      // the process dies between the two steps, a file with no row can stay on disk: it
      // exposes nothing, because it is never served without a row and its name is a random
      // UUID that cannot be enumerated.
      await Bun.write(target, clean.bytes);
      try {
        const record = await deps.assets.create({
          roomId: room.id,
          mimeType: clean.mimeType,
          width: clean.width,
          height: clean.height,
          sizeBytes: clean.bytes.length,
          path,
          uploadedBy: user.id,
        });
        return c.json(
          {
            id: record.id,
            mimeType: record.mimeType,
            width: record.width,
            height: record.height,
            sizeBytes: record.sizeBytes,
          },
          201,
        );
      } catch (error) {
        await unlink(target).catch(() => undefined);
        throw error;
      }
    },
  );
  return app;
}

/** Reading: `GET /api/assets/:id`. */
export function assetRoutes(deps: AssetDeps) {
  const app = new Hono<Env>();

  /** What the table shows to players and screens (D-69): the map and the visible tokens. */
  async function onTheTable(asset: AssetRecord): Promise<boolean> {
    const shown = await deps.scenes.getShown(asset.roomId);
    if (!shown) return false;
    if (shown.mapAssetId === asset.id) return true;
    const tokens = await deps.scenes.listTokens(shown.id);
    const dungeon = readDungeon(shown);
    return tokens.some(
      (t) => t.assetId === asset.id && tokenInSight(dungeon, t),
    );
  }

  app.get("/:id", async (c) => {
    // Who is asking comes first, and every way of not being allowed answers the same 404
    // (no session, unknown id, other room, not shown): the answer never tells whether an id exists.
    const user = await currentUser(deps.auth, deps.users, c.req.raw.headers);
    let display: Awaited<
      ReturnType<DisplaysRepository["getByCredentialHash"]>
    > = undefined;
    if (!user) {
      const credential = getCookie(c, deps.displayCookie);
      display = credential
        ? await deps.displays.getByCredentialHash(hashToken(credential))
        : undefined;
      if (!display || display.revokedAt !== null) {
        return c.json(notFound, 404);
      }
    }
    const asset = await deps.assets.get(c.req.param("id"));
    if (!asset) return c.json(notFound, 404);

    let visible: boolean;
    if (user) {
      const role = await deps.rooms.getMemberRole(asset.roomId, user.id);
      if (!role) return c.json(notFound, 404);
      visible =
        can(userActor(user), "room.board.edit", {
          roomId: asset.roomId,
          memberRole: role,
        }) ||
        // Whoever uploaded it may see it, for instance to preview a portrait.
        asset.uploadedBy === user.id ||
        (await onTheTable(asset));
    } else {
      visible = display!.roomId === asset.roomId && (await onTheTable(asset));
    }
    // Not visible is the same answer as not existing.
    if (!visible) return c.json(notFound, 404);

    const root = resolve(deps.dataDir);
    const target = resolve(root, asset.path);
    const rel = relative(root, target);
    if (rel.startsWith("..") || isAbsolute(rel)) return c.json(notFound, 404);
    const file = Bun.file(target);
    if (!(await file.exists())) return c.json(notFound, 404);

    return new Response(file, {
      headers: {
        "content-type": asset.mimeType,
        "cache-control": CACHE_CONTROL,
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; sandbox",
      },
    });
  });
  return app;
}
