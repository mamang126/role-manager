import type { CombatAction, GmCombatant } from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { inputClass } from "../../components/Field";
import { useCombatText } from "../../i18n/combat";
import { allEntriesQuery } from "../manual/api";
import { Term } from "../manual/TermPanel";
import { StatBlock } from "./StatBlock";

/**
 * One combatant. Closed, it says what is needed at a glance; opened, damage is one tap away
 * and the rest of what can be done with it follows.
 */
export function CombatantRow({
  roomId,
  combatant,
  current,
  hiddenRolls,
  run,
}: {
  roomId: string;
  combatant: GmCombatant;
  current: boolean;
  hiddenRolls: boolean;
  run(action: CombatAction): Promise<boolean>;
}) {
  const c = useCombatText();
  const { name, hitPoints, health, initiative } = combatant;
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <li
      aria-current={current ? "true" : undefined}
      className={`rounded-xl border-2 ${
        current ? "border-primary bg-secondary/40" : "border-border"
      }`}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={c(open ? "gm.close" : "gm.open", { name })}
        aria-describedby={`${panelId}-summary`}
        onClick={() => setOpen(!open)}
        className="flex w-full cursor-pointer items-center gap-3 rounded-xl p-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-lg bg-secondary text-lg font-bold tabular-nums"
        >
          {initiative ?? "—"}
        </span>
        <span id={`${panelId}-summary`} className="min-w-0 flex-1">
          <span
            className={`block truncate font-semibold ${
              health === "down" ? "line-through" : ""
            }`}
          >
            {name}
          </span>
          <span className="block text-sm text-muted-foreground">
            {[
              c("gm.hitPoints", {
                current: hitPoints.current,
                max: hitPoints.max,
              }),
              hitPoints.temp > 0 && c("gm.temp", { temp: hitPoints.temp }),
              c("gm.armorClass", { ac: combatant.armorClass }),
              health !== "healthy" && c(`health.${health}`),
              combatant.hidden && c("gm.hidden"),
              initiative === null && c("gm.noInitiative"),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
      </button>
      <div id={panelId} hidden={!open}>
        {open && (
          <Details
            roomId={roomId}
            combatant={combatant}
            hiddenRolls={hiddenRolls}
            run={run}
          />
        )}
      </div>
    </li>
  );
}

function Details({
  roomId,
  combatant,
  hiddenRolls,
  run,
}: {
  roomId: string;
  combatant: GmCombatant;
  hiddenRolls: boolean;
  run(action: CombatAction): Promise<boolean>;
}) {
  const c = useCombatText();
  const { id, name, kind, initiative } = combatant;
  const amountId = useId();
  const initiativeId = useId();
  const conditionId = useId();
  const [amount, setAmount] = useState("");
  const [value, setValue] = useState(String(initiative ?? ""));
  useEffect(() => setValue(String(initiative ?? "")), [initiative]);
  // Exhaustion has levels, which the sheet keeps; here a condition is on or off.
  const conditions = (useQuery(allEntriesQuery).data?.data ?? []).filter(
    (e) => e.type === "condition" && e.id !== "exhaustion",
  );
  const points = Math.trunc(Number(amount));

  async function apply(type: "damage" | "heal") {
    if (points < 1 || points > 999) return;
    if (await run({ type, id, amount: points })) setAmount("");
  }

  return (
    <div className="flex flex-col gap-3 border-t border-border p-3">
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void apply("damage");
        }}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor={amountId} className="text-sm font-medium">
            {c("gm.amount")}
          </label>
          <input
            id={amountId}
            type="number"
            inputMode="numeric"
            min={1}
            max={999}
            autoFocus
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={inputClass}
          />
        </div>
        <Button type="submit">{c("gm.damage")}</Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => void apply("heal")}
        >
          {c("gm.heal")}
        </Button>
      </form>

      <p className="text-sm">
        <Term entry="term/puntos-de-golpe">
          {c("gm.hitPoints", {
            current: combatant.hitPoints.current,
            max: combatant.hitPoints.max,
          })}
        </Term>
        {" · "}
        <Term entry="term/clase-de-armadura">
          {c("gm.armorClass", { ac: combatant.armorClass })}
        </Term>
        {" · "}
        <Term entry="term/iniciativa">{c("gm.initiative")}</Term>
        {kind === "character" && combatant.characterId && (
          <>
            {" · "}
            <a
              href={`/characters/${combatant.characterId}`}
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              {c("gm.sheet")}
            </a>
          </>
        )}
      </p>

      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run({
            type: "setInitiative",
            id,
            value: value.trim() === "" ? null : Math.trunc(Number(value)),
          });
        }}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor={initiativeId} className="text-sm font-medium">
            {c("gm.initiativeOf", { name })}
          </label>
          <input
            id={initiativeId}
            type="number"
            min={-20}
            max={99}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className={inputClass}
          />
        </div>
        <Button type="submit" variant="secondary">
          {c("gm.save")}
        </Button>
      </form>

      <div className="flex flex-col gap-2">
        {combatant.conditions.length > 0 && (
          <ul aria-label={c("gm.conditions")} className="flex flex-wrap gap-2">
            {combatant.conditions.map((condition) => {
              const label =
                conditions.find((e) => e.id === condition)?.name ?? condition;
              return (
                <li
                  key={condition}
                  className="flex items-center gap-1 rounded-full bg-secondary pl-3 text-sm"
                >
                  <Term entry={`condition/${condition}`}>{label}</Term>
                  <button
                    type="button"
                    aria-label={c("gm.removeCondition", { name: label })}
                    onClick={() =>
                      void run({
                        type: "condition",
                        id,
                        conditionId: condition,
                        on: false,
                      })
                    }
                    className="grid size-11 cursor-pointer place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    ×
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex flex-col gap-1">
          <label htmlFor={conditionId} className="text-sm font-medium">
            {c("gm.addCondition")}
          </label>
          <select
            id={conditionId}
            value=""
            onChange={(e) => {
              if (!e.target.value) return;
              void run({
                type: "condition",
                id,
                conditionId: e.target.value,
                on: true,
              });
            }}
            className={inputClass}
          >
            <option value="">—</option>
            {conditions
              .filter((e) => !combatant.conditions.includes(e.id))
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
          </select>
        </div>
      </div>

      {initiative === null && (
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-5"
            checked={combatant.surprised}
            onChange={(e) =>
              void run({ type: "update", id, surprised: e.target.checked })
            }
          />
          {c("gm.surprisedHint")}
        </label>
      )}

      <div className="flex flex-wrap gap-2">
        {kind === "monster" && (
          <Button
            variant="secondary"
            onClick={() =>
              void run({ type: "update", id, hidden: !combatant.hidden })
            }
          >
            {c(combatant.hidden ? "gm.show" : "gm.hide")}
          </Button>
        )}
        {combatant.canMoveUp && (
          <Button
            variant="secondary"
            onClick={() => void run({ type: "move", id, direction: -1 })}
          >
            {c("gm.tieUp")}
          </Button>
        )}
        {combatant.canMoveDown && (
          <Button
            variant="secondary"
            onClick={() => void run({ type: "move", id, direction: 1 })}
          >
            {c("gm.tieDown")}
          </Button>
        )}
        <Button
          variant="secondary"
          onClick={() => void run({ type: "remove", id })}
        >
          {c("gm.remove")}
        </Button>
      </div>

      {combatant.monsterId && (
        <StatBlock
          roomId={roomId}
          monsterId={combatant.monsterId}
          combatantId={id}
          hiddenRolls={hiddenRolls}
        />
      )}
    </div>
  );
}
