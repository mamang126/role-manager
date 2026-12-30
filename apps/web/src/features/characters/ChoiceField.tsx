import { useTranslation } from "react-i18next";
import { Term } from "../manual/TermPanel";
import { useNames, type Field, type Option } from "./labels";

/** Glossary entry of a label, when the glossary has one. */
const FIELD_TERMS: Record<string, string> = {
  classSkills: "term/habilidad",
  weaponMastery: "term/arma",
  expertise: "term/pericia",
  "species.size": "term/tamano",
  "species.skill": "term/habilidad",
  cantrips: "term/truco",
  spells: "term/conjuro",
  alignment: "term/alineamiento",
};

/** One decision: its options as radio buttons or checkboxes, with what each one means. */
export function ChoiceField({
  field,
  value,
  onChange,
}: {
  field: Field;
  value: readonly string[];
  onChange: (next: string[]) => void;
}) {
  const { t } = useTranslation();
  const names = useNames();
  const single = field.count === 1;
  const help = t(
    `characters.fieldHelp.${field.id}` as "characters.recommended",
    {
      defaultValue: "",
    },
  );
  const term = FIELD_TERMS[field.id];
  const label = names.field(field.id);

  const toggle = (id: string) => {
    if (single) onChange([id]);
    else if (value.includes(id)) onChange(value.filter((v) => v !== id));
    else if (value.length < field.count) onChange([...value, id]);
  };

  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="text-lg font-semibold">
        {term ? <Term entry={term}>{label}</Term> : label}
      </legend>
      {help && <p className="text-sm text-muted-foreground">{help}</p>}
      {!single && (
        <p role="status" className="text-sm font-medium">
          {t("characters.chosen", { n: value.length, count: field.count })}
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {field.options.map((o) => {
          const checked = value.includes(o.id);
          return (
            <OptionRow
              key={o.id}
              field={field}
              option={o}
              type={single ? "radio" : "checkbox"}
              checked={checked}
              disabled={
                !checked &&
                (o.taken || (!single && value.length >= field.count))
              }
              onToggle={() => toggle(o.id)}
            />
          );
        })}
      </ul>
    </fieldset>
  );
}

function OptionRow({
  field,
  option,
  type,
  checked,
  disabled,
  onToggle,
}: {
  field: Field;
  option: Option;
  type: "radio" | "checkbox";
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const names = useNames();
  const reason =
    field.id === "classId" ||
    field.id === "speciesId" ||
    field.id === "backgroundId"
      ? t(`characters.why.${field.id}`)
      : "";
  return (
    <li
      className={`rounded-md border p-3 ${checked ? "border-primary bg-secondary" : "border-border"} ${disabled ? "opacity-60" : ""}`}
    >
      <label className="flex min-h-11 cursor-pointer items-start gap-3">
        <input
          type={type}
          name={field.id}
          className="mt-1 size-5 shrink-0"
          checked={checked}
          disabled={disabled}
          onChange={onToggle}
        />
        <span className="flex min-w-0 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-2 font-medium">
            {names.option(field.id, option)}
            {option.recommended && (
              <span className="rounded-full border border-primary px-2 text-xs text-primary">
                {t("characters.recommended")}
              </span>
            )}
            {option.complexity && (
              <span className="text-xs font-normal text-muted-foreground">
                {t(`characters.complexity.${option.complexity}`)}
              </span>
            )}
            {option.taken && (
              <span className="text-xs font-normal text-muted-foreground">
                {t("characters.taken")}
              </span>
            )}
          </span>
          {option.description && (
            <span className="line-clamp-4 text-sm text-muted-foreground">
              {option.description}
            </span>
          )}
          {option.facts && <Facts facts={option.facts} />}
          {option.recommended && reason && (
            <span className="text-sm">{reason}</span>
          )}
        </span>
      </label>
      {option.ref && (
        <p className="pl-8 text-sm">
          <Term entry={option.ref}>{t("characters.more")}</Term>
          <span className="sr-only"> {names.option(field.id, option)}</span>
        </p>
      )}
    </li>
  );
}

function Facts({ facts }: { facts: NonNullable<Option["facts"]> }) {
  const { t } = useTranslation();
  const names = useNames();
  const lines: [string, string | undefined][] = [
    ["abilities", facts.abilities?.map(names.ability).join(", ")],
    ["feat", facts.feat],
    ["skills", facts.skills?.map(names.skill).join(", ")],
    ["tool", facts.tool],
    ["size", facts.size],
    ["speed", facts.speed],
    ["traits", facts.traits?.join(", ")],
    ["mastery", facts.mastery ? names.mastery(facts.mastery) : undefined],
  ];
  return (
    <span className="flex flex-col text-sm text-muted-foreground">
      {lines.map(
        ([key, value]) =>
          value && (
            <span key={key}>
              {t(`characters.facts.${key as "feat"}`)}: {value}
            </span>
          ),
      )}
    </span>
  );
}
