import type {
  CombatAction,
  CombatAttackRequest,
  CombatRollRequest,
  GmCombatView,
  PublicCombatView,
} from "@role-manager/protocol";
import type { AttackOutcome, Monster } from "@role-manager/system-dnd5e";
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
async function throwDice<T>(
  path: string,
  request: object,
): Promise<ApiResult<T>> {
  const body = { ...request, requestId: newRequestId() };
  const first = await api<T>("POST", path, body);
  return first.error === "network" ? api<T>("POST", path, body) : first;
}

export const sendMonsterRoll = (
  roomId: string,
  request: Omit<CombatRollRequest, "requestId">,
) => throwDice<Roll>(`/api/rooms/${roomId}/combat/roll`, request);

export interface AttackResult {
  outcome: AttackOutcome;
  /** Of the target. */
  armorClass: number;
  attack: Roll;
  /** Only when it hits and the attack deals damage. */
  damage?: { roll: Roll; types: string[] };
}

export const sendAttack = (
  roomId: string,
  request: Omit<CombatAttackRequest, "requestId">,
) => throwDice<AttackResult>(`/api/rooms/${roomId}/combat/attack`, request);
