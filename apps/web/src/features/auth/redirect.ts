/**
 * The page to go back to after signing in. Only a path of this same site is accepted:
 * anything else (another origin, `//host`, `/\host`, `javascript:`) becomes `/`, so a
 * crafted login link cannot send the person to a look-alike page.
 */
export function safeRedirect(target: unknown, fallback = "/"): string {
  if (typeof target !== "string" || target.length > 2000) return fallback;
  if (!target.startsWith("/") || target.startsWith("//")) return fallback;
  // Backslashes and control characters are treated as slashes or stripped by some browsers.
  for (const char of target) {
    if (char === "\\" || char.charCodeAt(0) < 0x20) return fallback;
  }
  try {
    const base = "http://placeholder.invalid";
    const url = new URL(target, base);
    if (url.origin !== base) return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}

/** The invitation token inside a `/invite/<token>` return path, so sign-in and sign-up keep it. */
export function invitationFromRedirect(redirect: unknown): string | undefined {
  const path = safeRedirect(redirect, "");
  const match = /^\/invite\/([A-Za-z0-9_-]{1,200})(?:[?#].*)?$/.exec(path);
  return match?.[1];
}
