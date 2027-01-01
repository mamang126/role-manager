import type { CharacterState, Sheet } from "@role-manager/system-dnd5e";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { inputClass } from "../../components/Field";
import { useSheetText } from "../../i18n/sheetView";
import { allEntriesQuery } from "../manual/api";
import { Term } from "../manual/TermPanel";
import { Label, Pips, Section } from "./sheetParts";
import { SHEET_TERMS } from "./terms";
import type { Play } from "./usePlay";

/** Active conditions as chips, a list to add one, exhaustion and heroic inspiration. */
export function Conditions({
  state,
  play,
}: {
  state: CharacterState;
  play: Play;
}) {
  const { t } = useTranslation();
  const s = useSheetText();
  const entries = useQuery(allEntriesQuery).data?.data;
  const all =
    entries?.filter((e) => e.type === "condition" && e.id !== "exhaustion") ??
    [];
  const active = all.filter((c) => state.conditions.includes(c.id));
  const available = all.filter((c) => !state.conditions.includes(c.id));

  return (
    <Section title={s("conditions")} term="conditions">
      <ul className="flex flex-wrap items-center gap-2">
        {active.length === 0 && (
          <li className="text-sm text-muted-foreground">{s("noConditions")}</li>
        )}
        {active.map((c) => (
          <li
            key={c.id}
            className="inline-flex items-center gap-1 rounded-full bg-secondary pl-3 text-sm font-medium"
          >
            <Term entry={`condition/${c.id}`}>{c.name}</Term>
            <button
              type="button"
              aria-label={s("removeCondition", { name: c.name })}
              disabled={play.busy}
              onClick={() =>
                void play.run({ type: "condition", id: c.id, on: false })
              }
              className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      <label className="flex flex-col gap-1 text-sm font-medium">
        <span className="sr-only">{s("addCondition")}</span>
        <select
          className={inputClass}
          aria-label={s("addCondition")}
          value=""
          disabled={play.busy || available.length === 0}
          onChange={(e) => {
            if (e.target.value) {
              void play.run({
                type: "condition",
                id: e.target.value,
                on: true,
              });
            }
          }}
        >
          <option value="">+ {s("addCondition")}</option>
          {available.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          className="size-5"
          checked={state.inspiration}
          disabled={play.busy}
          onChange={(e) =>
            void play.run({ type: "inspiration", value: e.target.checked })
          }
        />
        {t("characters.play.inspiration")}
      </label>
      <p className="-mt-2 text-sm">
        <Term entry={SHEET_TERMS.inspiration!}>
          {t("characters.play.inspirationHelp")}
        </Term>
      </p>
      <label className="flex flex-col gap-1 text-sm font-medium">
        {t("characters.play.exhaustion")}
        <select
          className={inputClass}
          value={state.exhaustion}
          disabled={play.busy}
          onChange={(e) =>
            void play.run({
              type: "exhaustion",
              level: Number(e.target.value),
            })
          }
        >
          {[0, 1, 2, 3, 4, 5, 6].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <p className="-mt-2 text-sm">
        <Term entry="condition/exhaustion">
          {t("characters.play.exhaustionHelp")}
        </Term>
      </p>
    </Section>
  );
}

/** Things with a few uses, as dots. */
export function LimitedUses({
  sheet,
  state,
  play,
}: {
  sheet: Sheet;
  state: CharacterState | undefined;
  play: Play;
}) {
  const { t } = useTranslation();
  const s = useSheetText();
  if (sheet.resources.length === 0) return null;
  return (
    <Section title={t("characters.sheet.resources")}>
      <ul className="flex flex-col gap-3">
        {sheet.resources.map((r) => {
          const left = Math.max(0, r.max - (state?.used[r.id] ?? 0));
          return (
            <li key={r.id} className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold">
                  {r.ref ? <Term entry={r.ref}>{r.name}</Term> : r.name}
                </p>
                <p className="text-xs text-muted-foreground">
                  <Label
                    term={r.recharge === "short" ? "shortRest" : "longRest"}
                  >
                    {t(`characters.sheet.recharge.${r.recharge}`)}
                  </Label>
                </p>
                <p className="text-xs">
                  {s("usesLeft", { count: left, max: r.max })}
                </p>
              </div>
              {state ? (
                <Pips
                  name={r.name}
                  left={left}
                  max={r.max}
                  busy={play.busy}
                  onDelta={(delta) =>
                    void play.run({ type: "resource", id: r.id, delta })
                  }
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
