import type { TFunction } from "i18next";
import type { ApiResult } from "./api";

/** A readable Spanish message for a failed request, with `specific` codes taking priority. */
export function errorText(
  t: TFunction,
  result: Pick<ApiResult<unknown>, "status" | "error">,
  specific: Record<string, string> = {},
): string {
  if (result.error && specific[result.error]) return specific[result.error]!;
  // The server refuses a write sent from an address other than PUBLIC_URL (D-39).
  if (result.error === "forbidden_origin") return t("common.wrongOrigin");
  if (result.status === 429) return t("common.tooMany");
  if (result.status === 403) return t("common.forbidden");
  if (result.status === 404) return t("common.notFound");
  return t("common.genericError");
}
