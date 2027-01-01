import type { AssistantView, CharacterData } from "@role-manager/system-dnd5e";
import { Button } from "@role-manager/ui";
import { useTranslation } from "react-i18next";
import { inputClass } from "../../components/Field";
import { Term } from "../manual/TermPanel";
import { useNames } from "./labels";

const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"] as const;
type Ability = (typeof ABILITIES)[number];
type Abilities = CharacterData["choices"]["abilities"];
type Scores = Abilities["base"];

const METHODS = ["standard", "pointBuy", "roll"] as const;

export function AbilitiesStep({
  abilities,
  creation,
  onChange,
  onRoll,
}: {
  abilities: Abilities;
  creation: AssistantView["creation"];
  onChange: (next: Abilities) => void;
  onRoll: () => void;
}) {
  const { t } = useTranslation();
  const { method, base, rolled } = abilities;

  const setMethod = (next: (typeof METHODS)[number]) => {
    const lowest = Math.min(
      ...Object.keys(creation.pointBuy.costs).map(Number),
    );
    onChange({
      ...abilities,
      method: next,
      base:
        next === "pointBuy"
          ? Object.fromEntries(ABILITIES.map((a) => [a, lowest]))
          : {},
    });
  };
  const setBase = (next: Scores) => onChange({ ...abilities, base: next });

  return (
    <div className="flex flex-col gap-5">
      <h3 className="text-lg font-semibold">
        <Term entry="term/puntuacion-de-caracteristica-y-modificador">
          {t("characters.abilities.heading")}
        </Term>
      </h3>
      <fieldset className="grid gap-2 sm:grid-cols-3">
        <legend className="mb-2 font-medium">
          {t("characters.fields.abilities.method")}
        </legend>
        {METHODS.map((m) => (
          <label
            key={m}
            className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border-2 bg-card p-3 ${method === m ? "border-primary bg-secondary" : "border-border"}`}
          >
            <input
              type="radio"
              name="method"
              className="mt-1 size-5 shrink-0"
              checked={method === m}
              onChange={() => setMethod(m)}
            />
            <span className="flex flex-col gap-1">
              <span className="flex flex-wrap items-center gap-2 font-medium">
                {t(`characters.abilities.methods.${m}`)}
                {m === "standard" && (
                  <span className="rounded-full border border-primary px-2 text-xs text-primary">
                    {t("characters.recommended")}
                  </span>
                )}
              </span>
              <span className="text-sm text-muted-foreground">
                {t(`characters.abilities.methodHelp.${m}`)}
              </span>
            </span>
          </label>
        ))}
      </fieldset>

      {method === "standard" && (
        <>
          {creation.standardArray && (
            <div className="flex flex-col gap-1">
              <Button
                variant="outline"
                className="min-h-11 min-w-11"
                onClick={() =>
                  setBase({ ...(creation.standardArray as Scores) })
                }
              >
                {t("characters.abilities.useArray")}
              </Button>
              <p className="text-sm text-muted-foreground">
                {t("characters.why.standard")}
              </p>
            </div>
          )}
          <Assign
            pool={creation.standardScores}
            base={base}
            onChange={setBase}
          />
        </>
      )}

      {method === "roll" &&
        (rolled ? (
          <>
            <p>
              {t("characters.abilities.rolled", { list: rolled.join(", ") })}
            </p>
            <Assign pool={rolled} base={base} onChange={setBase} />
          </>
        ) : (
          <Button className="min-h-11" onClick={onRoll}>
            {t("characters.abilities.roll")}
          </Button>
        ))}

      {method === "pointBuy" && (
        <PointBuy pointBuy={creation.pointBuy} base={base} onChange={setBase} />
      )}

      {method && (
        <Bonus abilities={abilities} creation={creation} onChange={onChange} />
      )}
    </div>
  );
}

/** Each of the six numbers goes to one ability; taking a used one swaps them. */
function Assign({
  pool,
  base: scores,
  onChange: change,
}: {
  pool: readonly number[];
  base: Scores;
  onChange: (next: Scores) => void;
}) {
  const names = useNames();
  const assign = (ability: Ability, value: number | undefined) => {
    const next: Scores = { ...scores };
    const previous = next[ability];
    if (value === undefined) delete next[ability];
    else {
      const holders = ABILITIES.filter(
        (a) => a !== ability && next[a] === value,
      );
      const copies = pool.filter((v) => v === value).length;
      const holder = holders[0];
      if (holder && holders.length >= copies) {
        if (previous === undefined) delete next[holder];
        else next[holder] = previous;
      }
      next[ability] = value;
    }
    change(next);
  };
  const values = [...new Set(pool)].sort((a, b) => b - a);
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {ABILITIES.map((a) => (
        <label key={a} className="flex flex-col gap-1 text-sm font-medium">
          {names.ability(a)}
          <select
            className={inputClass}
            value={scores[a] ?? ""}
            onChange={(e) =>
              assign(a, e.target.value ? Number(e.target.value) : undefined)
            }
          >
            <option value="">—</option>
            {values.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}

function PointBuy({
  pointBuy,
  base: scores,
  onChange: change,
}: {
  pointBuy: AssistantView["creation"]["pointBuy"];
  base: Scores;
  onChange: (next: Scores) => void;
}) {
  const { t } = useTranslation();
  const names = useNames();
  const cost = (v: number) => pointBuy.costs[String(v)];
  const spent = ABILITIES.reduce(
    (sum, a) => sum + (cost(scores[a] ?? 0) ?? 0),
    0,
  );
  const left = pointBuy.points - spent;
  return (
    <div className="flex flex-col gap-2">
      <p role="status" className="font-medium">
        {t("characters.abilities.points", {
          n: left,
          total: pointBuy.points,
        })}
      </p>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {ABILITIES.map((a) => {
          const value = scores[a] ?? 0;
          const up = cost(value + 1);
          const canRaise = up !== undefined && up - (cost(value) ?? 0) <= left;
          return (
            <li
              key={a}
              className="flex items-center justify-between gap-3 rounded-lg bg-card p-2 pl-3"
            >
              <span className="font-medium">{names.ability(a)}</span>
              <span className="flex items-center gap-3">
                <Button
                  variant="outline"
                  className="min-h-11 min-w-11"
                  aria-label={t("characters.abilities.lower", {
                    ability: names.ability(a),
                  })}
                  disabled={cost(value - 1) === undefined}
                  onClick={() => change({ ...scores, [a]: value - 1 })}
                >
                  −
                </Button>
                <span className="w-8 text-center tabular-nums">{value}</span>
                <Button
                  variant="outline"
                  className="min-h-11 min-w-11"
                  aria-label={t("characters.abilities.raise", {
                    ability: names.ability(a),
                  })}
                  disabled={!canRaise}
                  onClick={() => change({ ...scores, [a]: value + 1 })}
                >
                  +
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The increase of the background: +2 and +1, or +1 to its three abilities. */
function Bonus({
  abilities,
  creation,
  onChange,
}: {
  abilities: Abilities;
  creation: AssistantView["creation"];
  onChange: (next: Abilities) => void;
}) {
  const { t } = useTranslation();
  const names = useNames();
  const allowed = creation.bonusAbilities as Ability[];
  const { bonus, base } = abilities;
  const three = Object.values(bonus).length === 3;
  const two = allowed.find((a) => bonus[a] === 2);
  const one = three ? undefined : allowed.find((a) => bonus[a] === 1);
  const set = (next: Abilities["bonus"]) =>
    onChange({ ...abilities, bonus: next });
  const pair = (plusTwo?: Ability, plusOne?: Ability) =>
    set({
      ...(plusTwo ? { [plusTwo]: 2 } : {}),
      ...(plusOne && plusOne !== plusTwo ? { [plusOne]: 1 } : {}),
    });
  const select = (
    label: string,
    value: Ability | undefined,
    change: (a: Ability | undefined) => void,
  ) => (
    <label className="flex flex-col gap-1 text-sm font-medium">
      {label}
      <select
        className={inputClass}
        value={value ?? ""}
        onChange={(e) => change((e.target.value || undefined) as Ability)}
      >
        <option value="">—</option>
        {allowed.map((a) => (
          <option key={a} value={a}>
            {names.ability(a)}
          </option>
        ))}
      </select>
    </label>
  );

  if (allowed.length === 0) {
    return <p>{t("characters.abilities.bonusNeedsBackground")}</p>;
  }
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-lg font-semibold">
        {t("characters.abilities.bonusTitle")}
      </legend>
      <p className="text-sm text-muted-foreground">
        {t("characters.abilities.bonusHelp")}
      </p>
      <Button
        variant="outline"
        className="min-h-11 min-w-11"
        onClick={() => set(creation.recommendedBonus as Abilities["bonus"])}
      >
        {t("characters.abilities.useBonus")}
      </Button>
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="radio"
          name="spread"
          className="size-5"
          checked={!three}
          onChange={() => set(creation.recommendedBonus as Abilities["bonus"])}
        />
        {t("characters.abilities.spreadTwo")}
      </label>
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="radio"
          name="spread"
          className="size-5"
          checked={three}
          onChange={() => set(Object.fromEntries(allowed.map((a) => [a, 1])))}
        />
        {t("characters.abilities.spreadThree")}
      </label>
      {!three && (
        <div className="grid grid-cols-2 gap-3">
          {select(t("characters.abilities.plusTwo"), two, (a) => pair(a, one))}
          {select(t("characters.abilities.plusOne"), one, (a) => pair(two, a))}
        </div>
      )}
      <ul className="grid grid-cols-2 gap-1 text-sm">
        {ABILITIES.map((a) => (
          <li key={a}>
            {names.ability(a)}:{" "}
            {base[a] === undefined
              ? "—"
              : t("characters.abilities.total", {
                  n: base[a] + (bonus[a] ?? 0),
                })}
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
