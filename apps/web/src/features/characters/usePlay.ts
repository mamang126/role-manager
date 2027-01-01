import type { PlayAction } from "@role-manager/system-dnd5e";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api";
import { errorText } from "../../lib/errors";
import { queryClient } from "../../lib/queryClient";
import { characterQuery, type FullCharacter } from "./api";

export interface Play {
  /** Goes up with every change, so a notice can tell whether its change is still the last. */
  revision: number;
  busy: boolean;
  error: string | undefined;
  /** Result of the hit point die of the last short rest. */
  hitDieRoll: number | undefined;
  run: (action: PlayAction) => Promise<boolean>;
  undo: () => Promise<boolean>;
  move: (roomId: string | null) => Promise<boolean>;
}

/** Changes to a finished sheet. Every one is a request: the server does the sums. */
export function usePlay(character: FullCharacter): Play {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [hitDieRoll, setHitDieRoll] = useState<number>();
  const { id } = character;
  const { queryKey } = characterQuery(id);

  /** Whether the change was made. */
  async function send(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<boolean> {
    setBusy(true);
    setError(undefined);
    const result = await api<FullCharacter & { hitDieRoll?: number }>(
      method,
      `/api/characters/${id}/${path}`,
      body,
    );
    if (result.ok) {
      queryClient.setQueryData(queryKey, result);
      setHitDieRoll(result.data?.hitDieRoll);
    } else {
      setError(
        errorText(t, result, {
          conflict: t("characters.play.conflict"),
          no_hit_points: t("characters.play.noHitPoints"),
          no_hit_dice: t("characters.play.noHitDice"),
          inventory_full: t("characters.play.inventoryFull"),
          nothing_to_undo: t("characters.play.nothingToUndo"),
        }),
      );
      await queryClient.invalidateQueries({ queryKey });
    }
    setBusy(false);
    return result.ok;
  }

  return {
    revision: character.revision,
    busy,
    error,
    hitDieRoll,
    run: (action) =>
      send("POST", "play", { revision: character.revision, action }),
    undo: () => send("POST", "undo", { revision: character.revision }),
    move: (roomId) =>
      send("PUT", "room", { revision: character.revision, roomId }),
  };
}
