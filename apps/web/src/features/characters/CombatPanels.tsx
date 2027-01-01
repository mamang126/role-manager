import type { Sheet } from "@role-manager/system-dnd5e";
import { Button } from "@role-manager/ui";
import { Dices } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSheetText } from "../../i18n/sheetView";
import { RollButton, DiceButton } from "../dice/DiceButton";
import { useHelpMode } from "../manual/HelpMode";
import { Term } from "../manual/TermPanel";
import type { FullCharacter } from "./api";
import { BreakdownList, signed } from "./BreakdownValue";
import { useNames } from "./labels";
import { DialogHeading, Label, Section, SheetDialog } from "./sheetParts";
import { SHEET_TERMS } from "./terms";
import type { Play } from "./usePlay";

type Attack = Sheet["attacks"][number];

const MASTERY_RULES: Record<string, string> = {
  cleave: "hender",
  graze: "rozar",
  nick: "mellar",
  push: "empujar",
  sap: "debilitar",
  slow: "ralentizar",
  topple: "derribar",
  vex: "molestar",
};

function MasteryName({ id }: { id: string }) {
  const name = useNames().mastery(id);
  const rule = MASTERY_RULES[id];
  return rule ? <Term entry={`rule/${rule}`}>{name}</Term> : <>{name}</>;
}

/** One row per attack; the two buttons are the rolls. */
export function Attacks({ sheet }: { sheet: Sheet }) {
  const { t } = useTranslation();
  const s = useSheetText();
  const help = useHelpMode();
  const damageTypes = useNames().damage;
  const [detail, setDetail] = useState<Attack>();
  const nameOf = (a: Attack) => a.name || t("characters.sheet.unarmed");

  return (
    <Section title={s("attacks")} term="attacks">
      <div
        aria-hidden="true"
        className="grid grid-cols-[1fr_4.5rem_5.5rem] gap-2 px-1 text-xs text-muted-foreground"
      >
        <span />
        <span className="text-center">{s("attackColumn")}</span>
        <span className="text-center">{s("damageColumn")}</span>
      </div>
      <ul className="flex flex-col">
        {sheet.attacks.map((a) => {
          const name = nameOf(a);
          const bonus = a.damage.bonus.total;
          const damage = a.damage.dice
            ? `${a.damage.dice}${bonus ? ` ${signed(bonus)}` : ""}`
            : String(bonus);
          const hit = signed(a.toHit.total);
          const subtitle = [
            a.damage.type ? capitalize(damageTypes(a.damage.type)) : "",
            a.versatile
              ? t("characters.sheet.versatile", { dice: a.versatile })
              : "",
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <li
              key={a.id}
              className="grid grid-cols-[1fr_4.5rem_5.5rem] items-center gap-2 border-t border-border py-2 first:border-t-0"
            >
              <div className="min-w-0">
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setDetail(a)}
                  className={`min-h-11 max-w-full cursor-pointer truncate rounded-sm text-left font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    help?.on === false
                      ? ""
                      : "underline decoration-dotted underline-offset-2"
                  }`}
                >
                  {name}
                </button>
                {subtitle && (
                  <p className="-mt-2 truncate text-xs text-muted-foreground">
                    {subtitle}
                  </p>
                )}
              </div>
              <RollButton
                target={{
                  check: { kind: "attack", id: a.id },
                  title: t("characters.sheet.toHitOf", { name }),
                  dice: a.toHit.total ? `1d20 ${hit}` : "1d20",
                  disadvantage: a.notes.includes("heavy-disadvantage"),
                  details: <BreakdownList breakdown={a.toHit} />,
                }}
                shown={hit}
                className="inline-flex min-h-11 items-center justify-center gap-1 rounded-md bg-primary px-2 font-bold tabular-nums text-primary-foreground hover:bg-primary/90"
              >
                <Dices aria-hidden="true" className="size-4" />
                {hit}
              </RollButton>
              <RollButton
                target={{
                  check: { kind: "damage", id: a.id },
                  title: t("characters.sheet.damageOf", { name }),
                  dice: damage,
                  versatile: a.versatile !== undefined,
                  details: <BreakdownList breakdown={a.damage.bonus} />,
                }}
                shown={damage}
                className="inline-flex min-h-11 items-center justify-center rounded-md bg-secondary px-2 font-bold tabular-nums text-secondary-foreground hover:bg-border"
              >
                {damage}
              </RollButton>
            </li>
          );
        })}
      </ul>
      {detail && (
        <AttackDetail
          attack={detail}
          name={nameOf(detail)}
          onClose={() => setDetail(undefined)}
        />
      )}
    </Section>
  );
}

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

/** Everything about one attack, with where each number comes from. */
function AttackDetail({
  attack: a,
  name,
  onClose,
}: {
  attack: Attack;
  name: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const s = useSheetText();
  return (
    <SheetDialog label={name} onClose={onClose}>
      {(close) => (
        <div className="flex flex-col gap-3">
          <DialogHeading title={name} onClose={close} />
          <p className="text-sm">
            {a.id === "unarmed" ? (
              <Term entry="term/ataque-sin-armas">{name}</Term>
            ) : (
              <Term entry={`equipment/${a.id}`}>{name}</Term>
            )}
          </p>
          <div>
            <h3 className="font-semibold">
              <Label term="toHit">{s("attackToHit")}</Label>{" "}
              <span className="tabular-nums">{signed(a.toHit.total)}</span>
            </h3>
            <BreakdownList breakdown={a.toHit} />
          </div>
          <div>
            <h3 className="font-semibold">
              <Label term="damage">{s("attackDamage")}</Label>{" "}
              <span className="tabular-nums">
                {a.damage.dice || ""} {signed(a.damage.bonus.total)}
              </span>
            </h3>
            <BreakdownList breakdown={a.damage.bonus} />
          </div>
          {a.versatile && (
            <p className="text-sm">
              {t("characters.sheet.versatile", { dice: a.versatile })}
            </p>
          )}
          {a.propertiesText && (
            <p className="text-sm">
              <span className="font-semibold">{s("attackProperties")}: </span>
              {a.propertiesText}
            </p>
          )}
          {a.mastery && (
            <p className="text-sm">
              <Label term="mastery">{t("characters.sheet.mastery")}</Label>
              {": "}
              <MasteryName id={a.mastery} />
            </p>
          )}
          {a.notes.map((note) => (
            <p key={note} className="text-sm">
              {t(`characters.sheet.notesOf.${note as "rage"}`)}
            </p>
          ))}
        </div>
      )}
    </SheetDialog>
  );
}

/** At 0 hit points: the death saves, in reach without opening anything. */
export function DeathSaves({
  character,
  play,
}: {
  character: FullCharacter;
  play: Play;
}) {
  const { t } = useTranslation();
  const state = character.data.state;
  if (!state) return null;
  const current = Math.max(0, character.sheet.hitPoints.total - state.damage);
  if (current > 0) return null;
  const { successes, failures } = state.deathSaves;
  const zero = SHEET_TERMS.zeroHp!;
  return (
    <section
      aria-label={t("characters.play.deathSaves")}
      className="flex flex-col gap-2 rounded-lg border-2 border-danger p-3"
    >
      <p role="alert" className="font-semibold">
        <Term entry={zero}>
          {failures >= 3
            ? t("characters.play.dead")
            : successes >= 3
              ? t("characters.play.stable")
              : t("characters.play.down")}
        </Term>
      </p>
      <div className="flex items-center gap-2">
        <h2 className="font-semibold">
          <Label term="deathSaves">{t("characters.play.deathSaves")}</Label>
        </h2>
        <DiceButton
          check={{ kind: "deathSave" }}
          title={t("dice.kinds.deathSave")}
          dice="1d20"
        />
      </div>
      {(["success", "failure"] as const).map((result) => {
        const n = result === "success" ? successes : failures;
        const name = t(`characters.play.${result}`);
        return (
          <div key={result} className="flex items-center gap-3">
            <span className="w-16">{name}</span>
            <span className="w-12 whitespace-nowrap tabular-nums">{n} / 3</span>
            <Button
              variant="outline"
              className="size-11 p-0"
              aria-label={t("characters.play.less", { name })}
              disabled={play.busy || n === 0}
              onClick={() =>
                void play.run({ type: "deathSave", result, delta: -1 })
              }
            >
              −
            </Button>
            <Button
              variant="outline"
              className="size-11 p-0"
              aria-label={t("characters.play.more", { name })}
              disabled={play.busy || n === 3}
              onClick={() =>
                void play.run({ type: "deathSave", result, delta: 1 })
              }
            >
              +
            </Button>
          </div>
        );
      })}
    </section>
  );
}
