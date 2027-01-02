import type { PublicCombatView } from "@role-manager/protocol";
import { useCombatText } from "../../i18n/combat";

/** Which notice the player needs, from what the table sees. */
export function noticeFor(
  combat: PublicCombatView,
  mine: string,
): "yourTurn" | "youAreNext" | undefined {
  if (combat.round === 0) return undefined;
  if (combat.turnId === mine) return "yourTurn";
  return combat.nextId === mine ? "youAreNext" : undefined;
}

/** «¡Te toca!» or «Eres el siguiente», announced to screen readers too. */
export function TurnNotice({
  notice,
  name,
}: {
  notice: "yourTurn" | "youAreNext" | undefined;
  /** Said when there may be several characters of the same person. */
  name?: string;
}) {
  const c = useCombatText();
  return (
    <p
      role="status"
      className={
        notice === "yourTurn"
          ? "rounded-xl bg-primary px-4 py-3 text-center text-2xl font-bold text-primary-foreground"
          : notice
            ? "rounded-xl border-2 border-primary px-4 py-2 text-center font-semibold"
            : "sr-only"
      }
    >
      {notice && c(`banner.${notice}`)}
      {notice && name && ` · ${name}`}
    </p>
  );
}
