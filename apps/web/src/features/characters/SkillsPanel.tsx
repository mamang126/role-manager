import type { Sheet } from "@role-manager/system-dnd5e";
import { Dices } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSheetText } from "../../i18n/sheetView";
import { RollButton } from "../dice/DiceButton";
import { BreakdownList, signed } from "./BreakdownValue";
import { useNames } from "./labels";
import { orderSkills } from "./sheetLogic";
import { Section } from "./sheetParts";

const dice = (bonus: number) => (bonus ? `1d20 ${signed(bonus)}` : "1d20");

/** The six abilities, in a grid of three: the modifier and the save both roll. */
export function Abilities({ sheet }: { sheet: Sheet }) {
  const { t } = useTranslation();
  const s = useSheetText();
  const names = useNames();
  return (
    <Section title={s("abilities")} term="abilities">
      <ul className="grid grid-cols-3 gap-2">
        {Object.entries(sheet.abilities).map(([id, ability]) => {
          const save = sheet.saves[id as keyof Sheet["saves"]];
          const name = names.ability(id);
          const saveText = s("saveLabel", { n: signed(save.value.total) });
          const saveTitle = t("characters.sheet.saveOf", { ability: name });
          return (
            <li
              key={id}
              className="flex flex-col overflow-hidden rounded-lg bg-card"
            >
              <RollButton
                target={{
                  check: { kind: "ability", id: id as "str" },
                  title: name,
                  dice: dice(ability.modifier),
                  details: (
                    <div className="flex flex-col gap-2">
                      <BreakdownList breakdown={ability.score} />
                      <p className="text-muted-foreground">
                        {s("scoreOf", { name })}: {ability.score.total}
                      </p>
                    </div>
                  ),
                }}
                shown={signed(ability.modifier)}
                className="flex min-h-16 flex-col items-center justify-center px-1 pt-1 hover:bg-secondary"
              >
                <span className="text-xs">{name}</span>
                <span className="text-2xl font-bold tabular-nums">
                  {signed(ability.modifier)}
                </span>
              </RollButton>
              <RollButton
                target={{
                  check: { kind: "save", id: id as "str" },
                  title: saveTitle,
                  dice: dice(save.value.total),
                  details: <BreakdownList breakdown={save.value} />,
                }}
                shown={saveText}
                className={`flex min-h-11 items-center justify-center gap-1 px-1 text-xs tabular-nums hover:bg-secondary ${
                  save.proficient
                    ? "font-bold text-primary"
                    : "text-muted-foreground"
                }`}
              >
                {save.proficient && (
                  <>
                    <span aria-hidden="true">●</span>
                    <span className="sr-only">
                      {t("characters.sheet.proficient")}
                    </span>
                  </>
                )}
                {saveText}
              </RollButton>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/** Skills: what you are good at first, the rest after. Each whole row rolls. */
export function Skills({ sheet }: { sheet: Sheet }) {
  const { t } = useTranslation();
  const s = useSheetText();
  const names = useNames();
  const penalty = sheet.warnings.includes("stealth-disadvantage");
  const { good, rest } = orderSkills(sheet.skills, names.skill);

  const row = (skill: Sheet["skills"][number]) => {
    const name = names.skill(skill.id);
    const bonus = signed(skill.value.total);
    const disadvantage = penalty && skill.id === "stealth";
    return (
      <li key={skill.id} className="border-t border-border first:border-t-0">
        <RollButton
          target={{
            check: { kind: "skill", id: skill.id },
            title: name,
            dice: dice(skill.value.total),
            disadvantage,
            details: <BreakdownList breakdown={skill.value} />,
          }}
          shown={bonus}
          className="flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-1 text-left hover:bg-secondary"
        >
          <span className="min-w-0">
            <span className="font-semibold">{name}</span>
            <span className="text-xs text-muted-foreground">
              {" "}
              {names.ability(skill.ability)}
              {skill.expertise && ` · ${s("expertiseTag")}`}
              {disadvantage && ` · ${s("withDisadvantage")}`}
            </span>
            {skill.proficient && (
              <span className="sr-only">
                {" "}
                {t(
                  skill.expertise
                    ? "characters.sheet.expertise"
                    : "characters.sheet.proficient",
                )}
              </span>
            )}
          </span>
          <span className="flex shrink-0 items-center gap-2 font-bold tabular-nums">
            {bonus}
            <Dices aria-hidden="true" className="size-4 text-primary" />
          </span>
        </RollButton>
      </li>
    );
  };

  return (
    <>
      {good.length > 0 && (
        <Section title={s("goodAt")} term="skills">
          <ul className="flex flex-col">{good.map(row)}</ul>
        </Section>
      )}
      <Section
        title={good.length > 0 ? s("theRest") : t("characters.sheet.skills")}
      >
        <ul className="flex flex-col">{rest.map(row)}</ul>
      </Section>
    </>
  );
}
