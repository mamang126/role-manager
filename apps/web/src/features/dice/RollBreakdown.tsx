import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Term } from "../manual/TermPanel";
import { signed } from "../characters/BreakdownValue";
import { useNames } from "../characters/labels";
import { SHEET_TERMS } from "../characters/terms";
import type { Roll } from "./api";

/** «Sigilo», «Daño de maza»… or the formula of a free roll. */
export function rollTitle(
  t: TFunction,
  { label, formula }: Pick<Roll, "label" | "formula">,
  names: { ability(id: string): string; skill(id: string): string },
): string {
  if (!label) return formula;
  const thing = label.name || t("characters.sheet.unarmed");
  switch (label.kind) {
    case "ability":
      return names.ability(label.id ?? "");
    case "save":
      return t("characters.sheet.saveOf", {
        ability: names.ability(label.id ?? ""),
      });
    case "skill":
      return names.skill(label.id ?? "");
    case "attack":
      return t("characters.sheet.toHitOf", { name: thing });
    case "damage":
      return t("characters.sheet.damageOf", { name: thing });
    case "effect":
      return label.name || t("dice.kinds.effect");
    default:
      return t(`dice.kinds.${label.kind}`);
  }
}

export function useRollTitle() {
  const { t } = useTranslation();
  const names = useNames();
  return (roll: Pick<Roll, "label" | "formula">) => rollTitle(t, roll, names);
}

const PART_TERMS: Record<string, string> = {
  proficiency: SHEET_TERMS.proficiencyBonus!,
  expertise: "term/pericia",
};

/** «14 (dado) + 3 (Destreza) + 2 (competencia) = 19», each addend explained. */
export function RollBreakdown({ roll }: { roll: Roll }) {
  const { t } = useTranslation();
  const names = useNames();

  const partName = (part: Roll["parts"][number]) => {
    if (part.source.startsWith("ability:")) {
      return names.ability(part.source.slice("ability:".length));
    }
    return (
      part.name ?? t(`characters.sheet.sources.${part.source as "proficiency"}`)
    );
  };
  const partTerm = (part: Roll["parts"][number]) =>
    part.ref ??
    (part.source.startsWith("ability:")
      ? SHEET_TERMS.abilities
      : PART_TERMS[part.source]);

  // With a sheet the modifiers are explained one by one; a free roll keeps its constants.
  const constants = roll.label
    ? []
    : roll.terms.flatMap((term) =>
        term.kind === "constant" ? [term.sign * term.value] : [],
      );

  return (
    <p className="flex flex-wrap items-baseline gap-x-1">
      {roll.terms.map((term, i) =>
        term.kind === "dice"
          ? term.dice.map((die, j) => (
              <span key={`${i}-${j}`}>
                {(i > 0 || j > 0) && (term.sign < 0 ? "− " : die.kept && "+ ")}
                <span className={die.kept ? "" : "line-through opacity-60"}>
                  {die.value}
                </span>{" "}
                <span className="text-sm text-muted-foreground">
                  (d{die.faces}
                  {!die.kept && `, ${t("dice.discarded")}`})
                </span>
              </span>
            ))
          : null,
      )}
      {constants.map((n, i) => (
        <span key={`c${i}`}>{signed(n)}</span>
      ))}
      {roll.parts.map((part, i) => {
        const term = partTerm(part);
        return (
          <span key={`p${i}`}>
            {signed(part.value)}{" "}
            <span className="text-sm">
              (
              {term ? (
                <Term entry={term}>{partName(part)}</Term>
              ) : (
                partName(part)
              )}
              )
            </span>
          </span>
        );
      })}
      <span className="font-bold">= {roll.total}</span>
    </p>
  );
}
