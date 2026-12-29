/**
 * Who is looking at a view of the room:
 * - `gm`: the game master, who sees everything.
 * - `player`: a player, who sees only what is shared with them.
 * - `display`: the projected board (TV or tablet), which sees only public information.
 */
export type Audience = "gm" | "player" | "display";
