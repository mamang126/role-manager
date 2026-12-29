/** True if `url` points at this very machine, so a link or QR built on it fails on other devices. */
export function pointsToLocalhost(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "127.0.0.1" ||
    host.startsWith("127.") ||
    host === "[::1]" ||
    host === "::1" ||
    host === "0.0.0.0"
  );
}
