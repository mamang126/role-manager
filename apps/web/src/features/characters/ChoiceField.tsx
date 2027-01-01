import { cn } from "@role-manager/ui";
import { useViewText } from "../../i18n/charactersView";
import { Check, Star } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMediaQuery, WIDE_QUERY } from "../../lib/useMediaQuery";
import { Term, useTermPanel } from "../manual/TermPanel";
import { useNames, type Field, type Option } from "./labels";
import { sortByDifficulty } from "./optionOrder";
import { FIELD_TERMS } from "./terms";

const THREE_COLUMNS_QUERY = "(min-width: 640px)";
const REASONED = new Set(["classId", "speciesId", "backgroundId"]);

/**
 * One decision. A single choice is a grid of cards with the chosen one explained beside it
 * (below its row on narrow screens); several choices are a compact grid with a counter.
 */
export function ChoiceField({
  field,
  value,
  onChange,
  aside,
}: {
  field: Field;
  value: readonly string[];
  onChange: (next: string[]) => void;
  /** Extra content for the bottom of the explanation panel (the quick path). */
  aside?: ReactNode;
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
      <legend
        className={cn(
          "text-lg font-semibold",
          field.id === "classId" && "sr-only",
        )}
      >
        {term && field.id !== "classId" ? (
          <Term entry={term}>{label}</Term>
        ) : (
          label
        )}
      </legend>
      {help && <p className="text-sm text-muted-foreground">{help}</p>}
      {single ? (
        <Cards
          field={field}
          value={value}
          toggle={toggle}
          aside={aside}
          sorted={field.id === "classId"}
        />
      ) : (
        <>
          <p
            role="status"
            className="w-fit rounded-full bg-secondary px-3 py-1 text-sm font-medium"
          >
            {t("characters.chosen", { n: value.length, count: field.count })}
          </p>
          <ul className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
            {field.options.map((o) => {
              const checked = value.includes(o.id);
              return (
                <CompactOption
                  key={o.id}
                  field={field}
                  option={o}
                  checked={checked}
                  disabled={
                    !checked && (o.taken || value.length >= field.count)
                  }
                  onToggle={() => toggle(o.id)}
                />
              );
            })}
          </ul>
        </>
      )}
    </fieldset>
  );
}

function Cards({
  field,
  value,
  toggle,
  aside,
  sorted,
}: {
  field: Field;
  value: readonly string[];
  toggle: (id: string) => void;
  aside?: ReactNode;
  sorted: boolean;
}) {
  const v = useViewText();
  const wide = useMediaQuery(WIDE_QUERY);
  const threeColumns = useMediaQuery(THREE_COLUMNS_QUERY);
  const options = useMemo(
    () => (sorted ? sortByDifficulty(field.options) : field.options),
    [field.options, sorted],
  );
  const selected = options.findIndex((o) => value.includes(o.id));
  const chosen = selected >= 0 ? options[selected] : undefined;
  // Something to explain: otherwise a name is all a card has and there is no panel.
  const hasDetail = field.options.some(
    (o) => o.description || o.facts || o.ref || o.recommended,
  );
  const columns = threeColumns ? 3 : 2;
  // On narrow screens the explanation opens at the end of the row of the chosen card.
  const detailAfter =
    hasDetail && !wide && selected >= 0
      ? Math.min(
          options.length - 1,
          selected - (selected % columns) + columns - 1,
        )
      : -1;

  const detail = (
    <Detail
      field={field}
      option={chosen}
      aside={aside}
      empty={wide && hasDetail}
    />
  );
  return (
    <div
      className={cn(
        hasDetail && "lg:grid lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-6",
      )}
    >
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {options.flatMap((o, i) => [
          <OptionCard
            key={o.id}
            field={field}
            option={o}
            checked={value.includes(o.id)}
            disabled={!value.includes(o.id) && !!o.taken}
            onToggle={() => toggle(o.id)}
          />,
          i === detailAfter ? (
            <li key="detail" className="col-span-full">
              {detail}
            </li>
          ) : null,
        ])}
      </ul>
      {hasDetail && wide && (
        <div className="lg:sticky lg:top-4 lg:self-start">{detail}</div>
      )}
      {!hasDetail && aside}
      {hasDetail && !wide && !chosen && (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            {v("pickNothing")}
          </p>
          {aside}
        </>
      )}
    </div>
  );
}

function Bars({ level }: { level: NonNullable<Option["complexity"]> }) {
  const filled = { low: 1, medium: 2, high: 3 }[level];
  return (
    <span aria-hidden="true" className="flex gap-1">
      {[1, 2, 3].map((n) => (
        <span
          key={n}
          className={cn(
            "h-1.5 w-4 rounded-full",
            n <= filled ? "bg-primary" : "bg-border",
          )}
        />
      ))}
    </span>
  );
}

function Difficulty({ level }: { level: NonNullable<Option["complexity"]> }) {
  const v = useViewText();
  return (
    <span className="flex items-center gap-2 text-xs text-muted-foreground">
      <Bars level={level} />
      <span className="sr-only">{v("difficulty")}: </span>
      {v(
        level === "low"
          ? "difficultyLow"
          : level === "medium"
            ? "difficultyMedium"
            : "difficultyHigh",
      )}
    </span>
  );
}

function OptionCard({
  field,
  option,
  checked,
  disabled,
  onToggle,
}: {
  field: Field;
  option: Option;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const names = useNames();
  return (
    <li className="min-w-0">
      <label
        className={cn(
          "relative flex h-full min-h-11 cursor-pointer flex-col gap-1 rounded-lg border-2 bg-card p-3 focus-within:ring-2 focus-within:ring-ring",
          checked ? "border-primary bg-secondary" : "border-border",
          disabled && "cursor-not-allowed opacity-60",
        )}
      >
        <input
          type="radio"
          name={field.id}
          className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          checked={checked}
          disabled={disabled}
          onChange={onToggle}
        />
        <span className="flex items-start justify-between gap-2 font-semibold">
          <span className="min-w-0 break-words">
            {names.option(field.id, option)}
          </span>
          {checked && (
            <Check
              aria-hidden="true"
              className="size-4 shrink-0 text-primary"
            />
          )}
        </span>
        {option.description && (
          <span className="line-clamp-2 text-sm text-muted-foreground">
            {option.description}
          </span>
        )}
        {option.complexity && <Difficulty level={option.complexity} />}
        {option.recommended && (
          <span className="flex items-center gap-1 text-xs font-medium text-primary">
            <Star aria-hidden="true" className="size-3.5" />
            {t("characters.recommended")}
          </span>
        )}
        {option.taken && (
          <span className="text-xs text-muted-foreground">
            {t("characters.taken")}
          </span>
        )}
      </label>
    </li>
  );
}

/** What the chosen option means: its text, facts, why it is recommended and the manual. */
function Detail({
  field,
  option,
  aside,
  empty,
}: {
  field: Field;
  option: Option | undefined;
  aside?: ReactNode;
  /** Shows a prompt when nothing is chosen (the fixed panel is never blank). */
  empty: boolean;
}) {
  const { t } = useTranslation();
  const v = useViewText();
  const names = useNames();
  const panel = useTermPanel();
  if (!option) {
    return empty ? (
      <div className="flex flex-col gap-3 rounded-xl bg-card p-4">
        <p className="text-sm text-muted-foreground">{v("pickNothing")}</p>
        {aside}
      </div>
    ) : null;
  }
  const name = names.option(field.id, option);
  const reason =
    option.recommended && REASONED.has(field.id)
      ? t(`characters.why.${field.id as "classId"}`)
      : "";
  return (
    <div
      aria-live="polite"
      className="flex flex-col gap-3 rounded-xl bg-card p-4"
    >
      <h3 className="text-xl font-bold">{name}</h3>
      {option.recommended && (
        <p className="flex w-fit items-center gap-1 rounded-full bg-secondary px-3 py-1 text-sm font-medium text-primary">
          <Star aria-hidden="true" className="size-3.5" />
          {v("recommendedStart")}
        </p>
      )}
      {option.description && (
        <p className="text-sm">
          {option.complexity
            ? t("characters.likes", { what: option.description })
            : option.description}
        </p>
      )}
      {reason && <p className="text-sm">{reason}</p>}
      {option.complexity && (
        <p className="text-sm text-muted-foreground">
          {t(`characters.complexity.${option.complexity}`)}
        </p>
      )}
      {option.facts && <Facts facts={option.facts} />}
      {option.ref && panel && (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => panel.open(option.ref!)}
          className="flex min-h-11 w-fit items-center rounded-md text-sm font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {v("readMore")}
          <span className="sr-only"> {name}</span>
        </button>
      )}
      {aside}
    </div>
  );
}

function CompactOption({
  field,
  option,
  checked,
  disabled,
  onToggle,
}: {
  field: Field;
  option: Option;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const names = useNames();
  const name = names.option(field.id, option);
  return (
    <li
      className={cn(
        "flex min-w-0 flex-col rounded-lg border-2 bg-card px-3 py-1",
        checked ? "border-primary bg-secondary" : "border-border",
        disabled && "opacity-60",
      )}
    >
      <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
        <input
          type="checkbox"
          name={field.id}
          className="size-5 shrink-0"
          checked={checked}
          disabled={disabled}
          onChange={onToggle}
        />
        <span className="min-w-0 break-words">{name}</span>
      </label>
      {option.recommended && (
        <span className="flex items-center pb-1 gap-1 text-xs text-primary">
          <Star aria-hidden="true" className="size-3.5" />
          {t("characters.recommended")}
        </span>
      )}
      {option.taken && (
        <span className="pb-1 text-xs text-muted-foreground">
          {t("characters.taken")}
        </span>
      )}
      {option.description && (
        <span className="line-clamp-2 pb-1 text-xs text-muted-foreground">
          {option.description}
        </span>
      )}
      {option.facts && <Facts facts={option.facts} />}
      {option.ref && (
        <span className="pb-1 text-sm">
          <Term entry={option.ref}>{t("characters.more")}</Term>
          <span className="sr-only"> {name}</span>
        </span>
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
    <span className="flex flex-col gap-0.5 text-sm text-muted-foreground">
      {lines.map(
        ([key, value]) =>
          value && (
            <span key={key}>
              <span className="font-medium text-foreground">
                {t(`characters.facts.${key as "feat"}`)}:
              </span>{" "}
              {value}
            </span>
          ),
      )}
    </span>
  );
}
