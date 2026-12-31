import { hashToken, type DisplaysRepository } from "@role-manager/db";
import type { RoomsRepository, UsersRepository } from "@role-manager/db";
import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import type { Auth } from "../auth";
import { requireUser } from "../http";
import { allowed, roomAccess, type RoomEnv } from "./room-access";

/*
 * GIPHY asks that every request to it come from the browser, so the key has to reach the
 * browsers that show the board: the game master's and the paired screens'. Nobody else.
 */

const noStore = { "cache-control": "no-store" } as const;

export interface GifRoutesDeps {
  auth: Auth;
  users: UsersRepository;
  rooms: RoomsRepository;
  displays: DisplaysRepository;
  displayCookie: string;
  apiKey: string | undefined;
}

/** `GET /api/rooms/:roomId/gifs`: for whoever may change the board. */
export function roomGifRoutes(deps: GifRoutesDeps) {
  const app = new Hono<RoomEnv>();
  app.get(
    "/:roomId/gifs",
    requireUser(deps.auth, deps.users),
    roomAccess(deps.rooms),
    (c) => {
      if (!allowed(c, "room.board.edit")) {
        return c.json({ error: "forbidden" }, 403);
      }
      return c.json({ apiKey: deps.apiKey ?? null }, 200, noStore);
    },
  );
  return app;
}

/** `GET /api/displays/gifs`: for a paired screen. */
export function displayGifRoutes(deps: GifRoutesDeps) {
  const app = new Hono();
  app.get("/gifs", async (c) => {
    const credential = getCookie(c, deps.displayCookie);
    const display = credential
      ? await deps.displays.getByCredentialHash(hashToken(credential))
      : undefined;
    if (!display || display.revokedAt !== null) {
      return c.json({ error: "unauthorized" }, 401, noStore);
    }
    return c.json({ apiKey: deps.apiKey ?? null }, 200, noStore);
  });
  return app;
}
