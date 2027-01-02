import type { PublicCombatView } from "@role-manager/protocol";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { TurnOrder, useCombatTitle } from "./TurnOrder";

/** The turn order of the screen's room, asked again when the server says it changed. */
export function useDisplayCombat() {
  const [combat, setCombat] = useState<PublicCombatView | null>(null);
  const refresh = useCallback(() => {
    void api<{ combat: PublicCombatView | null }>(
      "GET",
      "/api/displays/combat",
    ).then((result) => {
      // A failed request keeps what is shown; the next change asks again.
      if (result.data) setCombat(result.data.combat);
    });
  }, []);
  return { combat, refresh };
}

/** Beside the board, big enough to read from a chair. Nothing to touch. */
export function DisplayTurns({ combat }: { combat: PublicCombatView }) {
  const title = useCombatTitle();
  const list = useRef<HTMLDivElement>(null);
  // Nobody can scroll a television: a long list moves so that whose turn it is stays in
  // sight, with the one before above and those who come after below.
  useEffect(() => {
    const box = list.current;
    const current = box?.querySelector<HTMLElement>('[aria-current="true"]');
    if (box && current) {
      box.scrollTop = current.offsetTop - current.offsetHeight;
    }
  }, [combat]);
  return (
    <section
      aria-label={title(combat)}
      aria-live="polite"
      className="dark pointer-events-none absolute right-4 top-4 z-10 flex max-h-[55%] w-[min(24rem,40vw)] flex-col gap-2 overflow-hidden rounded-xl border border-border bg-card/95 p-3 text-foreground shadow-lg"
    >
      <h2 className="px-3 text-xl font-bold">{title(combat)}</h2>
      <div ref={list} className="relative min-h-0 overflow-hidden">
        <TurnOrder combat={combat} large />
      </div>
    </section>
  );
}
