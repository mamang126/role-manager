import { DICE_COLORS } from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormError } from "../../components/Field";
import { api } from "../../lib/api";
import { errorText } from "../../lib/errors";
import { queryClient } from "../../lib/queryClient";
import { useRoomEvents } from "../rooms/useRoomEvents";
import { rollsQuery } from "./api";
import { RollBreakdown, useRollTitle } from "./RollBreakdown";

/** Others' results appear once their dice have stopped, not before. */
const REVEAL_DELAY_MS = 1600;

/**
 * The rolls of the room, live: each with who threw, what, the breakdown and the total.
 * It owns the subscription, so keep one mounted per room page.
 */
export function RollList({ roomId, isGm }: { roomId: string; isGm: boolean }) {
  const { t } = useTranslation();
  const title = useRollTitle();
  const { data: rolls } = useQuery(rollsQuery(roomId));
  const [error, setError] = useState<string>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const refresh = () =>
    void queryClient.invalidateQueries({
      queryKey: rollsQuery(roomId).queryKey,
    });
  useRoomEvents(
    roomId,
    (event) => {
      if (event.type !== "roll.new") return;
      clearTimeout(timer.current);
      timer.current = setTimeout(refresh, REVEAL_DELAY_MS);
    },
    refresh,
  );
  useEffect(() => () => clearTimeout(timer.current), []);

  async function reveal(id: string) {
    const result = await api("POST", `/api/rooms/${roomId}/rolls/${id}/reveal`);
    setError(result.ok ? undefined : errorText(t, result));
    refresh();
  }

  return (
    <>
      {error && <FormError message={error} />}
      {rolls?.length === 0 && <p>{t("dice.empty")}</p>}
      <ul className="flex flex-col gap-2" aria-live="polite">
        {rolls?.map((roll) => (
          <li
            key={roll.id}
            className="flex items-start justify-between gap-3 rounded-md border border-border p-3"
          >
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-sm">
                {roll.color && (
                  <span
                    aria-hidden="true"
                    className="mr-1 inline-block size-3 rounded-full border border-border"
                    style={{ backgroundColor: DICE_COLORS[roll.color] }}
                  />
                )}
                <span className="font-semibold">
                  {roll.characterName ?? roll.userName}
                </span>
                {" · "}
                {title(roll)}
                {roll.hidden && (
                  <span className="text-muted-foreground">
                    {" "}
                    ·{" "}
                    {roll.revealed ? t("dice.wasRevealed") : t("dice.onlyYou")}
                  </span>
                )}
              </p>
              <RollBreakdown roll={roll} />
              {isGm && roll.hidden && !roll.revealed && (
                <div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-11"
                    onClick={() => void reveal(roll.id)}
                  >
                    {t("dice.reveal")}
                  </Button>
                </div>
              )}
            </div>
            <span
              aria-hidden="true"
              className="text-2xl font-bold leading-none tabular-nums"
            >
              {roll.total}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
