export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data: T | undefined;
  /** The server's error code (`not_found`, `last_gm`…), when there is one. */
  error: string | undefined;
}

/** JSON request to the server. Never throws on an HTTP error: the caller decides what to show. */
export async function api<T = unknown>(
  method: string,
  path: string,
  body?: unknown,
): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, status: 0, data: undefined, error: "network" };
  }
  const json: unknown = await res.json().catch(() => undefined);
  const error =
    !res.ok && json && typeof json === "object" && "error" in json
      ? String((json as { error: unknown }).error)
      : undefined;
  return {
    ok: res.ok,
    status: res.status,
    data: res.ok ? (json as T) : undefined,
    error,
  };
}
