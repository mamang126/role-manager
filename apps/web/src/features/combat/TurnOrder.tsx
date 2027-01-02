import type { PublicCombatView } from "@role-manager/protocol";
import { useCombatText } from "../../i18n/combat";

/** The turn order as the table knows it: names, whose turn and roughly how each one is. */
export function TurnOrder({
  combat,
  large = false,
}: {
  combat: PublicCombatView;
  /** For the screen, read from across the room. */
  large?: boolean;
}) {
  const c = useCombatText();
  return (
    <ol className="flex flex-col gap-1">
      {combat.combatants.map((one) => {
        const current = one.id === combat.turnId;
        const next = one.id === combat.nextId;
        return (
          <li
            key={one.id}
            aria-current={current ? "true" : undefined}
            className={`flex items-baseline justify-between gap-3 rounded-lg border-2 px-3 py-1.5 ${
              current ? "border-primary bg-secondary" : "border-transparent"
            } ${one.health === "down" ? "text-muted-foreground" : ""}`}
          >
            <span
              // On the screen a long name takes two lines: nobody can hover to read it.
              className={`min-w-0 ${large ? "text-2xl break-words" : "truncate"} ${
                current ? "font-bold" : "font-medium"
              }`}
            >
              {one.name}
              {one.mine && ` ${c("turns.you")}`}
            </span>
            <span
              className={`shrink-0 text-muted-foreground ${large ? "text-lg" : "text-sm"}`}
            >
              {[
                current ? c("turns.current") : next ? c("turns.next") : "",
                one.health === "healthy" ? "" : c(`health.${one.health}`),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** «Turnos · Asalto 2» or «Preparando el combate». */
export function useCombatTitle() {
  const c = useCombatText();
  return (combat: { round: number }) =>
    combat.round > 0
      ? `${c("turns.title")} · ${c("round", { round: combat.round })}`
      : c("preparing");
}
