import type { Sheet } from "@role-manager/system-dnd5e";
import { Button } from "@role-manager/ui";
import { BookOpen, Dices, Undo2, X } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSheetText } from "../../i18n/sheetView";
import { RollButton } from "../dice/DiceButton";
import { useTermPanel } from "../manual/TermPanel";
import type { FullCharacter } from "./api";
import { BreakdownList, BreakdownValue, signed } from "./BreakdownValue";
import { useNames } from "./labels";
import { groupSpells, slotCast } from "./sheetLogic";
import { Label, Pips, Section } from "./sheetParts";
import type { Play } from "./usePlay";

type Spell = Sheet["spellcasting"]["spells"][number];

/** Spells by what they cost. «Lanzar» spends the slot in the same tap (D-88). */
export function Spells({
  sheet,
  state,
  play,
}: {
  sheet: Sheet;
  state: FullCharacter["data"]["state"];
  play: Play;
}) {
  const { t } = useTranslation();
  const s = useSheetText();
  const names = useNames();
  const consult = useTermPanel();
  const reason = useId();
  // Its «Deshacer» undoes the last change, so it goes away as soon as there is another one.
  const [told, setTold] = useState<{ text: string; revision: number }>();
  const notice = told?.revision === play.revision ? told.text : undefined;
  const setNotice = (text?: string) =>
    setTold(text ? { text, revision: play.revision + 1 } : undefined);
  const { spells, slots, slotRecharge, byAbility } = sheet.spellcasting;
  const groups = groupSpells(spells);
  const cast = slotCast(slots, state?.slotsUsed ?? 0);
  const noSlots = s(slotRecharge === "short" ? "noSlotsShort" : "noSlots");

  async function castSpell(spell: Spell) {
    const resource = resourceOf(spell);
    if (resource && resource.left > 0) {
      const ok = await play.run({
        type: "resource",
        id: resource.id,
        delta: 1,
      });
      if (ok) {
        setNotice(
          s("castResourceDone", {
            name: spell.name,
            resource: resource.name,
            count: resource.left - 1,
            max: resource.max,
          }),
        );
      }
      return;
    }
    const ok = await play.run({ type: "slot", delta: 1 });
    if (ok) {
      setNotice(
        s("castDone", { name: spell.name, count: cast.after, max: slots }),
      );
    }
  }

  function resourceOf(spell: Spell) {
    const r = sheet.resources.find((x) => x.id === spell.resource);
    if (!r) return undefined;
    return { ...r, left: Math.max(0, r.max - (state?.used[r.id] ?? 0)) };
  }

  const row = (spell: Spell, canCast: boolean) => {
    const resource = resourceOf(spell);
    const viaResource = canCast && resource !== undefined && resource.left > 0;
    const blocked = canCast && !viaResource && !cast.canCast;
    return (
      <li
        key={spell.id}
        className="flex items-center gap-1 border-t border-border py-1 first:border-t-0"
      >
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{spell.name}</p>
          <p className="text-xs text-muted-foreground">
            {t(`characters.sheet.spellKinds.${spell.kind}`)} · {spell.from.name}
            {spell.ritual && ` · ${s("ritualTag")}`}
          </p>
        </div>
        <Button
          variant="ghost"
          className="size-11 shrink-0 p-0"
          aria-haspopup="dialog"
          aria-label={s("whatItDoes", { name: spell.name })}
          onClick={() => consult?.open(`spell/${spell.id}`)}
        >
          <BookOpen aria-hidden="true" className="size-5" />
        </Button>
        {canCast && (
          <Button
            variant="outline"
            className="h-11 shrink-0 px-4"
            aria-label={
              viaResource
                ? s("castWithResource", {
                    name: spell.name,
                    resource: resource.name,
                  })
                : s("castOf", { name: spell.name })
            }
            aria-describedby={blocked ? reason : undefined}
            disabled={play.busy || blocked || !state}
            onClick={() => void castSpell(spell)}
          >
            {s("cast")}
          </Button>
        )}
      </li>
    );
  };

  const group = (
    title: string,
    help: string | undefined,
    list: Spell[],
    canCast: boolean,
  ) =>
    list.length > 0 && (
      <Section title={title}>
        {help && <p className="-mt-1 text-sm text-muted-foreground">{help}</p>}
        {canCast && !cast.canCast && (
          <p id={reason} className="text-sm text-danger">
            {noSlots}
          </p>
        )}
        <ul className="flex flex-col">{list.map((sp) => row(sp, canCast))}</ul>
      </Section>
    );

  return (
    <div className="flex flex-col gap-5">
      {slots > 0 && (
        <Section title={s("slots")} term="slots">
          <div className="flex items-center justify-between gap-2">
            <p>{s("slotsLeft", { count: cast.left, max: slots })}</p>
            {state && (
              <Pips
                name={s("slotName")}
                left={cast.left}
                max={slots}
                busy={play.busy}
                onDelta={(delta) => void play.run({ type: "slot", delta })}
              />
            )}
          </div>
          <p className="text-xs text-muted-foreground">{s("slotsHelp")}</p>
        </Section>
      )}

      {Object.entries(byAbility).map(([ability, values]) => {
        const name = names.ability(ability);
        // A character can have spells of two abilities: each button says which ones it is for.
        const sources = [
          ...new Set(
            spells
              .filter((sp) => sp.ability === ability)
              .map((sp) => sp.from.name),
          ),
        ];
        return (
          <div key={ability} className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <RollButton
                target={{
                  check: { kind: "spellAttack", id: ability as "int" },
                  title: s("spellAttackOf", { ability: name }),
                  dice: `1d20 ${signed(values.attack.total)}`,
                  details: <BreakdownList breakdown={values.attack} />,
                }}
                shown={signed(values.attack.total)}
                className="inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-3 font-bold text-primary-foreground hover:bg-primary/90"
              >
                <Dices aria-hidden="true" className="size-4" />
                {s("spellAttackRoll", {
                  ability: name,
                  n: signed(values.attack.total),
                })}
              </RollButton>
              <span className="flex items-center gap-1 text-sm">
                <Label term="saveDc">{t("characters.sheet.saveDc")}</Label>
                <BreakdownValue
                  label={s("spellDcOf", { ability: name })}
                  breakdown={values.saveDc}
                  className="text-base font-bold"
                />
              </span>
            </div>
            {sources.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {s("spellsUsing", { sources: sources.join(", ") })}
              </p>
            )}
          </div>
        );
      })}

      {group(s("cantrips"), s("cantripsHelp"), groups.cantrips, false)}
      {group(s("atWill"), undefined, groups.atWill, false)}
      {group(s("prepared"), undefined, groups.prepared, true)}
      {group(s("book"), s("bookHelp"), groups.book, false)}

      <div role="status">
        {notice && (
          <div className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-md items-center gap-2 rounded-lg bg-foreground p-3 text-background shadow-lg lg:bottom-4">
            <p className="min-w-0 flex-1 text-sm font-medium">{notice}</p>
            <button
              type="button"
              aria-label={t("characters.play.undo")}
              disabled={play.busy}
              onClick={async () => {
                if (await play.undo()) setNotice(undefined);
              }}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-md px-2 text-sm font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              <Undo2 aria-hidden="true" className="size-4" />
              {s("undoShort")}
            </button>
            <button
              type="button"
              aria-label={t("manual.panel.close")}
              onClick={() => setNotice(undefined)}
              className="inline-flex size-11 cursor-pointer items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
