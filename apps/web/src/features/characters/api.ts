import type {
  AssistantView,
  CharacterData,
  Issue,
  Sheet,
  TurnHelp,
} from "@role-manager/system-dnd5e";
import { queryOptions } from "@tanstack/react-query";
import { api } from "../../lib/api";

export type Health = "healthy" | "hurt" | "down";
export type Portrait = CharacterData["portrait"];

export interface FullCharacter {
  access: "full";
  id: string;
  revision: number;
  status: "draft" | "ready";
  roomId: string | null;
  isOwner: boolean;
  canUndo: boolean;
  data: CharacterData;
  sheet: Sheet;
  issues: Issue[];
}

/** A line of a list: your own sheets, or all of them for the game master. */
export interface CharacterItem {
  access: "full";
  id: string;
  revision: number;
  status: "draft" | "ready";
  roomId: string | null;
  name: string;
  className: string;
  speciesName: string;
  portrait: Portrait;
  health?: Health;
  hitPoints?: { current: number; max: number };
}

/** What the other players see of a character (PE-10). */
export interface CharacterSummary {
  access: "summary";
  id: string;
  name: string;
  className: string;
  portrait: Portrait;
  health: Health;
}

export const portraitIcons: Record<Portrait, string> = {
  sword: "🗡️",
  shield: "🛡️",
  bow: "🏹",
  staff: "🪄",
  lute: "🪕",
  leaf: "🍃",
  flame: "🔥",
  moon: "🌙",
  sun: "☀️",
  skull: "💀",
  star: "⭐",
  paw: "🐾",
};

export interface ReadyMade {
  classId: string;
  name: string;
  portrait: Portrait;
  className: string;
  speciesName: string;
}

export const readyMadeQuery = queryOptions({
  queryKey: ["characters", "pregenerated"],
  queryFn: async () =>
    (await api<ReadyMade[]>("GET", "/api/characters/pregenerated")).data ?? [],
  staleTime: Infinity,
});

export const myCharactersQuery = queryOptions({
  queryKey: ["characters"],
  queryFn: async () =>
    (await api<CharacterItem[]>("GET", "/api/characters")).data ?? [],
});

export const characterQuery = (id: string) =>
  queryOptions({
    queryKey: ["character", id],
    queryFn: () =>
      api<FullCharacter | CharacterSummary>("GET", `/api/characters/${id}`),
  });

export const roomCharactersQuery = (roomId: string) =>
  queryOptions({
    queryKey: ["room", roomId, "characters"],
    queryFn: async () =>
      (
        await api<(CharacterItem | CharacterSummary)[]>(
          "GET",
          `/api/rooms/${roomId}/characters`,
        )
      ).data ?? [],
  });

export const assistantQuery = (id: string, revision: number) =>
  queryOptions({
    queryKey: ["character", id, "assistant", revision],
    queryFn: async () =>
      (await api<AssistantView>("GET", `/api/characters/${id}/assistant`))
        .data ?? null,
  });

/** What the sheet allows in a turn; asked again after every change to it. */
export const turnQuery = (id: string, revision: number) =>
  queryOptions({
    queryKey: ["character", id, "turn", revision],
    queryFn: async () =>
      (await api<TurnHelp>("GET", `/api/characters/${id}/turn`)).data ?? null,
  });
