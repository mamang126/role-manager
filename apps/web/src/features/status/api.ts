export const HEALTH_PATH = "/api/health";

/** Asks the server whether the API is healthy. Resolves to true only for a 2xx answer. */
export async function fetchHealth(
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const res = await fetchFn(HEALTH_PATH);
    return res.ok;
  } catch {
    return false;
  }
}
