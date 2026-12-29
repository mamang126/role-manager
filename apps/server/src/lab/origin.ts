/**
 * Lab WebSocket origin check. A tablet or TV on the LAN opens the dev server with its own IP,
 * so the origin is not PUBLIC_URL. Accepting "origin host == Host header" is the standard
 * same-origin test: the browser sets both, and an attacker page on another site never matches.
 * Only used by /ws/lab; /ws and /ws/public keep the strict PUBLIC_URL check.
 */
export function isLabOrigin(
  origin: string | undefined,
  host: string | undefined,
): boolean {
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
