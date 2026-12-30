import type { DiceColor } from "@role-manager/protocol";
import type { RollCheck } from "@role-manager/system-dnd5e";
import { queryOptions } from "@tanstack/react-query";
import { api, type ApiResult } from "../../lib/api";

export type RollMode = "normal" | "advantage" | "disadvantage";

export interface Die {
  faces: number;
  value: number;
  kept: boolean;
}

export type RolledTerm =
  | { kind: "dice"; sign: 1 | -1; faces: number; dice: Die[] }
  | { kind: "constant"; sign: 1 | -1; value: number };

export interface Roll {
  id: string;
  userName: string;
  mine: boolean;
  hidden: boolean;
  revealed: boolean;
  createdAt: number;
  characterName?: string;
  label?: { kind: RollCheck["kind"]; id?: string; name?: string };
  formula: string;
  mode: RollMode;
  /** The colour of the dice of who threw: it tells the rolls of the table apart. */
  color?: DiceColor;
  terms: RolledTerm[];
  total: number;
  natural?: number;
  parts: { value: number; source: string; ref?: string; name?: string }[];
  seed: number;
}

export interface RollRequest {
  characterId?: string;
  roomId?: string;
  check?: RollCheck;
  formula?: string;
  mode?: RollMode;
  hidden?: boolean;
  color?: DiceColor;
}

/** `crypto.randomUUID` needs HTTPS; this also works over plain HTTP on a home network. */
export function newRequestId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

/** Sends one throw. A lost answer is asked again with the same id, so it is not rethrown. */
export async function sendRoll(
  request: RollRequest,
  requestId = newRequestId(),
): Promise<ApiResult<Roll>> {
  const body = { ...request, requestId };
  const first = await api<Roll>("POST", "/api/rolls", body);
  return first.error === "network"
    ? api<Roll>("POST", "/api/rolls", body)
    : first;
}

export const rollsQuery = (roomId: string) =>
  queryOptions({
    queryKey: ["room", roomId, "rolls"],
    queryFn: async () =>
      (await api<Roll[]>("GET", `/api/rooms/${roomId}/rolls`)).data ?? [],
  });
