import type { GmCombatant } from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { useId, useState } from "react";
import { inputClass } from "../../components/Field";
import { useCombatText } from "../../i18n/combat";
import { Term } from "../manual/TermPanel";
import { sendCombat } from "./api";

/** On the card of a creature that is in no fight: brings it in, and nobody else. */
export function TokenJoin({
  roomId,
  sceneId,
  tokenId,
  starts,
}: {
  roomId: string;
  sceneId: string;
  tokenId: string;
  /** With no combat yet, the party goes in too. */
  starts: boolean;
}) {
  const c = useCombatText();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function join() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const result = await sendCombat(roomId, {
      type: "addFromScene",
      sceneId,
      tokenIds: [tokenId],
      characters: starts,
    });
    setBusy(false);
    setFailed(!result.ok);
  }

  return (
    <div className="mt-1 flex flex-col gap-2 border-t border-border p-1 pt-2">
      <Button className="h-11" disabled={busy} onClick={() => void join()}>
        {c("gm.joinFight")}
      </Button>
      {failed && (
        <p role="alert" className="text-sm font-medium text-danger">
          {c("gm.failed")}
        </p>
      )}
    </div>
  );
}

/** The combat of a creature, on the card of its token: hit points and damage at hand. */
export function TokenCombat({
  roomId,
  combatant,
  onOpen,
}: {
  roomId: string;
  combatant: GmCombatant;
  /** Opens its row in the combat, with conditions and attacks. */
  onOpen(): void;
}) {
  const c = useCombatText();
  const amountId = useId();
  const [amount, setAmount] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const { id, hitPoints } = combatant;

  async function apply(type: "damage" | "heal") {
    const points = Math.trunc(Number(amount));
    if (busy || points < 1 || points > 999) return;
    setBusy(true);
    setFailed(false);
    const result = await sendCombat(roomId, { type, id, amount: points });
    setBusy(false);
    if (result.ok) setAmount("");
    else setFailed(true);
  }

  return (
    <div className="mt-1 flex flex-col gap-2 border-t border-border p-1 pt-2">
      <p className="text-sm">
        <Term entry="term/puntos-de-golpe">
          {c("gm.hitPoints", {
            current: hitPoints.current,
            max: hitPoints.max,
          })}
        </Term>
        {" · "}
        <Term entry="term/clase-de-armadura">
          {c("gm.armorClass", { ac: combatant.armorClass })}
        </Term>
        {combatant.health !== "healthy" &&
          ` · ${c(`health.${combatant.health}`)}`}
      </p>
      <form
        className="flex items-center gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          void apply("damage");
        }}
      >
        <label htmlFor={amountId} className="sr-only">
          {c("gm.amount")}
        </label>
        <input
          id={amountId}
          type="number"
          inputMode="numeric"
          min={1}
          max={999}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className={`${inputClass} w-20`}
        />
        <Button type="submit" className="h-11">
          {c("gm.damage")}
        </Button>
        <Button
          type="button"
          variant="secondary"
          className="h-11"
          onClick={() => void apply("heal")}
        >
          {c("gm.heal")}
        </Button>
      </form>
      {failed && (
        <p role="alert" className="text-sm font-medium text-danger">
          {c("gm.failed")}
        </p>
      )}
      <Button variant="secondary" className="h-11" onClick={onOpen}>
        {c("gm.openRow")}
      </Button>
    </div>
  );
}
