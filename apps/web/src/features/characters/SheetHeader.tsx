import { Dices, Heart, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSheetText } from "../../i18n/sheetView";
import { RollButton } from "../dice/DiceButton";
import { HelpNote, HelpToggle } from "../manual/HelpMode";
import { Term } from "../manual/TermPanel";
import { portraitIcons, type FullCharacter } from "./api";
import { BreakdownList, BreakdownValue, signed } from "./BreakdownValue";
import { HealthDialog } from "./HealthDialog";
import { healthFill, healthTone } from "./sheetLogic";
import { Label } from "./sheetParts";
import type { Play } from "./usePlay";

const metres = (n: number) => `${String(n).replace(".", ",")} m`;

/** Portrait, name, health bar and the four numbers used at every turn. */
export function SheetHeader({
  character,
  play,
}: {
  character: FullCharacter;
  play: Play;
}) {
  const { t } = useTranslation();
  const s = useSheetText();
  const [healthOpen, setHealthOpen] = useState(false);
  const { data, sheet } = character;
  const state = data.state;
  const max = sheet.hitPoints.total;
  const current = Math.max(0, max - (state?.damage ?? 0));
  const temp = state?.tempHp ?? 0;
  const tone = healthTone(current, max);
  const label = (key: string) => t(`characters.sheet.${key as "armorClass"}`);
  const initiative = sheet.initiative.total;

  return (
    <header className="flex flex-col gap-3 rounded-lg bg-card p-3">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex size-12 shrink-0 items-center justify-center rounded-full bg-secondary text-3xl"
        >
          {portraitIcons[data.portrait]}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold">{data.name}</h1>
          <p className="text-sm text-muted-foreground">
            {(
              [
                ["species", data.choices.speciesId, sheet.speciesName],
                ["class", data.choices.classId, sheet.className],
                ["background", data.choices.backgroundId, sheet.backgroundName],
              ] as const
            ).map(
              ([type, entryId, name]) =>
                entryId && (
                  <span key={type}>
                    <Term entry={`${type}/${entryId}`}>{name}</Term>
                    {" · "}
                  </span>
                ),
            )}
            <Label term="level">{t("characters.sheet.level", { n: 1 })}</Label>
          </p>
        </div>
        <HelpToggle />
      </div>
      <HelpNote />

      {state && (
        <>
          <button
            type="button"
            aria-haspopup="dialog"
            aria-label={s("healthBar", {
              current,
              max,
              temp: temp > 0 ? s("healthBarTemp", { n: temp }) : "",
            })}
            onClick={() => setHealthOpen(true)}
            className="flex min-h-14 w-full cursor-pointer flex-col gap-2 rounded-lg bg-background px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex items-center gap-2" aria-hidden="true">
              <Heart
                className={`size-5 ${tone === "danger" ? "text-danger" : "text-success"}`}
              />
              <span className="text-xl font-bold tabular-nums">
                {current} / {max}
              </span>
              {temp > 0 && (
                <span className="text-sm font-semibold text-primary">
                  {s("tempShort", { n: temp })}
                </span>
              )}
              <span className="ml-auto text-xs text-muted-foreground">
                {s("healthTap")}
              </span>
            </span>
            <span
              aria-hidden="true"
              className="h-2.5 w-full overflow-hidden rounded-full bg-secondary"
            >
              <span
                className={`block h-full rounded-full ${tone === "danger" ? "bg-danger" : "bg-success"}`}
                style={{ width: `${healthFill(current, max) * 100}%` }}
              />
            </span>
          </button>
          {healthOpen && (
            <HealthDialog
              character={character}
              play={play}
              onClose={() => setHealthOpen(false)}
            />
          )}
        </>
      )}

      <div className="grid grid-cols-4 gap-1">
        <Tile term="armorClass" text={s("armorShort")}>
          <BreakdownValue
            label={label("armorClass")}
            breakdown={sheet.armorClass}
            unstyled
            className="whitespace-nowrap rounded-md text-xl font-bold hover:bg-secondary"
          />
        </Tile>
        <Tile term="initiative" text={label("initiative")}>
          <RollButton
            target={{
              check: { kind: "initiative" },
              title: label("initiative"),
              dice: initiative ? `1d20 ${signed(initiative)}` : "1d20",
              details: <BreakdownList breakdown={sheet.initiative} />,
            }}
            shown={signed(initiative)}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md bg-primary px-2 text-xl font-bold tabular-nums text-primary-foreground hover:bg-primary/90"
          >
            <Dices aria-hidden="true" className="size-4" />
            {signed(initiative)}
          </RollButton>
        </Tile>
        <Tile term="speed" text={label("speed")}>
          <BreakdownValue
            label={label("speed")}
            breakdown={sheet.speed}
            display={metres(sheet.speed.total)}
            unstyled
            className="whitespace-nowrap rounded-md text-xl font-bold hover:bg-secondary"
          />
        </Tile>
        <Tile term="passivePerception" text={s("passiveShort")}>
          <BreakdownValue
            label={label("passivePerception")}
            breakdown={sheet.passivePerception}
            unstyled
            className="whitespace-nowrap rounded-md text-xl font-bold hover:bg-secondary"
          />
        </Tile>
      </div>

      {sheet.warnings.length > 0 && (
        <ul className="flex flex-col gap-1 text-xs text-danger">
          {sheet.warnings.map((w) => (
            <li key={w} className="flex items-start gap-1">
              <TriangleAlert
                aria-hidden="true"
                className="mt-0.5 size-3.5 shrink-0"
              />
              {t(`characters.sheet.warnings.${w as "armor-untrained"}`)}
            </li>
          ))}
        </ul>
      )}
    </header>
  );
}

function Tile({
  term,
  text,
  children,
}: {
  term: string;
  text: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-0.5 text-center">
      {children}
      <span className="text-xs leading-tight text-muted-foreground">
        <Label term={term}>{text}</Label>
      </span>
    </div>
  );
}
