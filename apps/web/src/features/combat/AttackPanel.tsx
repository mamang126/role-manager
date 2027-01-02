import type {
  CombatAction,
  CombatAttackRequest,
  GmCombatant,
} from "@role-manager/protocol";
import type { MonsterEntry } from "@role-manager/system-dnd5e";
import { Button } from "@role-manager/ui";
import { useEffect, useId, useRef, useState } from "react";
import { inputClass } from "../../components/Field";
import { useCombatText } from "../../i18n/combat";
import { signed } from "../characters/BreakdownValue";
import { Term } from "../manual/TermPanel";
import { sendAttack, type AttackResult } from "./api";

const MODES = ["normal", "advantage", "disadvantage"] as const;

/**
 * One attack from start to end: choose whom, the server says whether it hits and how much it
 * hurts, and one tap takes it from the target.
 */
export function AttackPanel({
  roomId,
  combatantId,
  section,
  index,
  entry,
  others,
  hiddenRolls,
  run,
}: {
  roomId: string;
  combatantId: string;
  section: CombatAttackRequest["section"];
  index: number;
  entry: MonsterEntry;
  /** Everyone else in the combat. */
  others: GmCombatant[];
  hiddenRolls: boolean;
  run(action: CombatAction): Promise<boolean>;
}) {
  const c = useCombatText();
  const group = useId();
  const amountId = useId();
  const [mode, setMode] = useState<(typeof MODES)[number]>("normal");
  const [options, setOptions] = useState([0]);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [made, setMade] = useState<AttackResult & { targetId: string }>();
  const [amount, setAmount] = useState("");
  const [applied, setApplied] = useState(false);
  const answer = useRef<HTMLDivElement>(null);
  // With a long list of targets the answer would be out of sight on a phone.
  useEffect(() => {
    if (made) answer.current?.scrollIntoView({ block: "nearest" });
  }, [made]);

  // The party first; an enemy at 0 hit points is not worth attacking.
  const choices = others
    .filter((x) => x.kind === "character" || x.health !== "down")
    .sort(
      (a, b) => Number(b.kind === "character") - Number(a.kind === "character"),
    );
  const target = made && others.find((x) => x.id === made.targetId);
  const points = Math.trunc(Number(amount));
  // Which damage can be chosen, and what comes in by itself with advantage.
  const damages = (entry.damage ?? []).map((d, option) => ({ ...d, option }));
  const optional = damages.filter((d) => !d.ifAdvantage);
  const onAdvantage = damages.filter((d) => d.ifAdvantage);

  async function strike(targetId: string) {
    if (pending) return;
    setPending(true);
    setFailed(false);
    setMade(undefined);
    setApplied(false);
    const sent = await sendAttack(roomId, {
      combatantId,
      targetId,
      section,
      index,
      options,
      mode,
      hidden: hiddenRolls,
    });
    setPending(false);
    if (!sent.data) return setFailed(true);
    setMade({ ...sent.data, targetId });
    setAmount(String(sent.data.damage?.roll.total ?? ""));
  }

  async function apply(id: string) {
    if (points < 1 || points > 999 || applied) return;
    setApplied(true);
    if (!(await run({ type: "damage", id, amount: points }))) {
      setApplied(false);
      setFailed(true);
    }
  }

  return (
    <div
      role="group"
      aria-label={c("attack.title", { name: entry.name })}
      className="flex flex-col gap-3 rounded-xl border-2 border-primary p-3"
    >
      <fieldset className="flex flex-col">
        <legend className="text-sm font-semibold">
          <Term entry="term/tirada-de-ataque">{c("attack.how")}</Term>
        </legend>
        <div className="flex flex-wrap gap-x-3">
          {MODES.map((one) => (
            <label
              key={one}
              className="flex min-h-11 items-center gap-2 text-sm"
            >
              <input
                type="radio"
                name={group}
                className="size-5"
                checked={mode === one}
                onChange={() => setMode(one)}
              />
              {c(`attack.mode.${one}`)}
            </label>
          ))}
        </div>
        <p className="text-sm">
          <Term entry="rule/ventaja-y-desventaja">{c("attack.modeHelp")}</Term>
        </p>
      </fieldset>

      {onAdvantage.map((damage) => (
        <p key={damage.option} className="text-sm text-muted-foreground">
          {c("attack.onAdvantage", {
            formula: `${damage.formula} ${damage.types.join(", ")}`,
          })}
        </p>
      ))}

      {optional.length > 1 && (
        <fieldset className="flex flex-col">
          <legend className="text-sm font-semibold">
            {c("attack.damages")}
          </legend>
          {optional.map(({ option, ...damage }) => (
            <label
              key={option}
              className="flex min-h-11 items-center gap-2 text-sm"
            >
              <input
                type="checkbox"
                className="size-5"
                checked={options.includes(option)}
                onChange={(e) =>
                  setOptions((now) =>
                    e.target.checked
                      ? [...now, option].sort((a, b) => a - b)
                      : now.length > 1
                        ? now.filter((x) => x !== option)
                        : now,
                  )
                }
              />
              {damage.formula} {damage.types.join(", ")}
            </label>
          ))}
          <p className="text-sm text-muted-foreground">
            {c("attack.damagesHelp")}
          </p>
        </fieldset>
      )}

      <div className="flex flex-col gap-1">
        <h5 className="text-sm font-semibold">{c("attack.who")}</h5>
        {choices.length === 0 ? (
          <p className="text-sm">{c("attack.nobody")}</p>
        ) : (
          choices.map((one) => (
            <Button
              key={one.id}
              variant="secondary"
              className="h-auto justify-between py-2 whitespace-normal"
              disabled={pending}
              onClick={() => void strike(one.id)}
            >
              <span className="text-left">{one.name}</span>
              <span className="shrink-0 tabular-nums">
                {c("gm.armorClass", { ac: one.armorClass })}
                {one.health === "down" && ` · ${c("health.down")}`}
              </span>
            </Button>
          ))
        )}
      </div>

      {failed && (
        <p role="alert" className="text-sm font-medium text-danger">
          {c("gm.failed")}
        </p>
      )}

      <div ref={answer} className="flex flex-col gap-3 empty:hidden">
        <div role="status" className="flex flex-col gap-1 empty:hidden">
          {made && target && (
            <>
              <p className="text-base font-bold">
                {c(`attack.outcome.${made.outcome}`, {
                  name: target.name,
                  total: made.attack.total,
                  ac: made.armorClass,
                })}
              </p>
              <p className="text-sm text-muted-foreground">
                {c("attack.dice", {
                  natural: made.attack.natural ?? "",
                  bonus: signed(entry.attack ?? 0),
                })}
              </p>
            </>
          )}
        </div>

        {made?.damage && target && (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void apply(target.id);
            }}
          >
            <div className="flex flex-col gap-1">
              <label htmlFor={amountId} className="text-sm font-medium">
                {c("attack.damage", { types: made.damage.types.join(", ") })}
              </label>
              <input
                id={amountId}
                type="number"
                inputMode="numeric"
                min={1}
                max={999}
                disabled={applied}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={inputClass}
              />
              <p className="text-sm text-muted-foreground">
                {made.damage.roll.formula} · {c("attack.adjust")}
              </p>
            </div>
            {applied ? (
              <p role="status" className="text-sm font-semibold">
                {c("attack.applied", {
                  name: target.name,
                  current: target.hitPoints.current,
                  max: target.hitPoints.max,
                })}
              </p>
            ) : (
              <Button
                type="submit"
                className="h-auto py-2 whitespace-normal"
                disabled={points < 1}
              >
                {c("attack.apply", { amount: points || 0, name: target.name })}
              </Button>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
