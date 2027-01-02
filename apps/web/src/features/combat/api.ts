import type {
  CombatAction,
  CombatRollRequest,
  GmCombatView,
  PublicCombatView,
} from "@role-manager/protocol";
import type { Monster } from "@role-manager/system-dnd5e";
import { queryOptions } from "@tanstack/react-query";
import { api, type ApiResult } from "../../lib/api";
import { queryClient } from "../../lib/queryClient";
import { newRequestId, type Roll } from "../dice/api";

export type CombatView = GmCombatView | PublicCombatView;

export interface BestiaryItem {
  id: string;
  name: string;
  challenge: string;
  armorClass: number;
  hitPoints: number;
}

export const combatQuery = (roomId: string) =>
  queryOptions({
    queryKey: ["room", roomId, "combat"],
    queryFn: async () =>
      (
        await api<{ combat: CombatView | null }>(
          "GET",
          `/api/rooms/${roomId}/combat`,
        )
      ).data?.combat ?? null,
  });

export const bestiaryQuery = (roomId: string) =>
  queryOptions({
    queryKey: ["room", roomId, "bestiary"],
    queryFn: async () =>
      (await api<BestiaryItem[]>("GET", `/api/rooms/${roomId}/bestiary`))
        .data ?? [],
    staleTime: Infinity,
  });

export const monsterQuery = (roomId: string, monsterId: string) =>
  queryOptions({
    queryKey: ["room", roomId, "bestiary", monsterId],
    queryFn: async () =>
      (await api<Monster>("GET", `/api/rooms/${roomId}/bestiary/${monsterId}`))
        .data ?? null,
    staleTime: Infinity,
  });

/** Sends what the game master did; the answer is the new state. */
export async function sendCombat(
  roomId: string,
  action: CombatAction,
): Promise<ApiResult<{ combat: GmCombatView | null }>> {
  const result = await api<{ combat: GmCombatView | null }>(
    "POST",
    `/api/rooms/${roomId}/combat`,
    action,
  );
  const key = combatQuery(roomId).queryKey;
  if (result.data) queryClient.setQueryData(key, result.data.combat);
  // Refused or lost: what is on screen may be old.
  else await queryClient.invalidateQueries({ queryKey: key });
  return result;
}

/** A lost answer is asked again with the same id, so it is not rethrown. */
export async function sendMonsterRoll(
  roomId: string,
  request: Omit<CombatRollRequest, "requestId">,
): Promise<ApiResult<Roll>> {
  const body = { ...request, requestId: newRequestId() };
  const path = `/api/rooms/${roomId}/combat/roll`;
  const first = await api<Roll>("POST", path, body);
  return first.error === "network" ? api<Roll>("POST", path, body) : first;
}
