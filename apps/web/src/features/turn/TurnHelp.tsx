import type {
  TurnHelp as Help,
  TurnOption,
  TurnRoll,
} from "@role-manager/system-dnd5e";
import { Button } from "@role-manager/ui";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { Dices, ListChecks } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useTurnText, type TurnTextKey } from "../../i18n/turn";
import { turnQuery, type FullCharacter } from "../characters/api";
import { useNames } from "../characters/labels";
import { DialogHeading, SheetDialog } from "../characters/sheetParts";
import type { Play } from "../characters/usePlay";
import { RollButton } from "../dice/DiceButton";
import { allEntriesQuery } from "../manual/api";
import { useTermPanel } from "../manual/TermPanel";
import { useTurnMarks } from "./useTurnMarks";

type Group = "start" | "action" | "bonus" | "movement" | "reaction" | "onHit";
type Marks = ReturnType<typeof useTurnMarks>;

const ORDER: Group[] = [
  "start",
  "action",
  "bonus",
  "movement",
  "reaction",
  "onHit",
];
/** Groups that are spent once a turn. */
const SPENDABLE = ["action", "bonus", "movement", "reaction"] as const;
const spendable = (group: Group): group is (typeof SPENDABLE)[number] =>
  (SPENDABLE as readonly string[]).includes(group);

/**
 * «¿Qué puedo hacer en mi turno?» on the sheet (PV-2): the button and what it opens. `turn`
 * names the turn of the combat when it is this character's.
 */
export function TurnHelp({
  character,
  play,
  turn,
}: {
  character: FullCharacter;
  play: Play;
  turn: string | undefined;
}) {
  const x = useTurnText();
  const [open, setOpen] = useState(false);
  const marks = useTurnMarks(character.id, turn, (auto) => {
    if (auto) setOpen(true);
  });
  return (
    <>
      <Button
        variant="outline"
        className="min-h-12 w-full border-primary text-base font-bold"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <ListChecks aria-hidden="true" />
        {x("open")}
      </Button>
      {open && (
        <TurnDialog
          character={character}
          play={play}
          marks={marks}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function TurnDialog({
  character,
  play,
  marks,
  onClose,
}: {
  character: FullCharacter;
  play: Play;
  marks: Marks;
  onClose: () => void;
}) {
  const x = useTurnText();
  const result = useQuery({
    ...turnQuery(character.id, character.revision),
    // Spending something asks again; the list stays meanwhile.
    placeholderData: keepPreviousData,
  });
  const help = result.data;

  return (
    <SheetDialog label={x("title")} onClose={onClose} width="sm:max-w-lg">
      {(close) => (
        <div className="flex flex-col gap-4">
          <DialogHeading title={x("title")} onClose={close} />
          <p className="text-sm text-muted-foreground">{x("intro")}</p>
          {!help && (
            <p role="status">{x(result.isPending ? "loading" : "failed")}</p>
          )}
          {help && <TurnBody help={help} play={play} marks={marks} />}
          {play.error && (
            <p role="alert" className="text-sm text-danger">
              {play.error}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-5"
                checked={marks.auto}
                onChange={(e) => marks.setAuto(e.target.checked)}
              />
              {x("auto")}
            </label>
            <Button variant="outline" size="sm" onClick={marks.reset}>
              {x("reset")}
            </Button>
          </div>
        </div>
      )}
    </SheetDialog>
  );
}

function TurnBody({
  help,
  play,
  marks,
}: {
  help: Help;
  play: Play;
  marks: Marks;
}) {
  const x = useTurnText();
  const entries = useQuery(allEntriesQuery).data?.data;
  const condition = (id: string) =>
    entries?.find((e) => e.type === "condition" && e.id === id)?.name ?? id;

  return (
    <>
      {help.status !== "ok" && (
        <p
          role="status"
          className="rounded-md border-2 border-primary p-3 font-semibold"
        >
          {x(`status.${help.status}`)}
        </p>
      )}
      {help.warnings.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-md bg-secondary p-3 text-sm">
          {help.warnings.map((w) => (
            <li key={w.key}>
              {x(`warnings.${w.key}`, {
                conditions: w.conditions?.map(condition).join(", ") ?? "",
                value: w.value ?? 0,
              })}
            </li>
          ))}
        </ul>
      )}
      {ORDER.map((group) => {
        const options = help[group];
        // Nothing to start with or to add to a hit: no heading either.
        if (!spendable(group) && options.length === 0) return null;
        const spent = spendable(group) && marks.spent.has(group);
        return (
          <section key={group} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-primary">
              <h3 className="text-lg font-bold">{x(`groups.${group}`)}</h3>
              {spendable(group) && (
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-5"
                    checked={spent}
                    onChange={(e) => marks.mark(group, e.target.checked)}
                  />
                  {x(`spent.${group}`)}
                </label>
              )}
            </div>
            {spent && (
              <p className="text-sm font-medium text-muted-foreground">
                {x("alreadySpent")}
              </p>
            )}
            {spendable(group) && options.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {x(`none.${group}`)}
              </p>
            )}
            <div className={spent ? "opacity-70" : ""}>
              <Options
                group={group}
                options={options}
                help={help}
                play={play}
                marks={marks}
              />
            </div>
          </section>
        );
      })}
    </>
  );
}

interface RowProps {
  group: Group;
  help: Help;
  play: Play;
  marks: Marks;
}

/** The action is long: attacks, spells and features apart, and what anyone can do, folded. */
function Options({ options, ...rest }: RowProps & { options: TurnOption[] }) {
  const x = useTurnText();
  const rows = (list: TurnOption[]) => (
    <ul className="flex flex-col divide-y divide-border">
      {list.map((option) => (
        <Row key={option.id} option={option} {...rest} />
      ))}
    </ul>
  );
  if (rest.group !== "action") return rows(options);

  const isAttack = (o: TurnOption) =>
    o.kind === "weapon" || o.key === "grapple" || o.key === "shove";
  const attacks = options.filter(isAttack);
  const spells = options.filter((o) => o.kind === "spell");
  const features = options.filter(
    (o) => o.kind === "feature" || o.kind === "item",
  );
  const basics = options.filter((o) => o.kind === "basic" && !isAttack(o));
  const titled = (key: TurnTextKey, list: TurnOption[]) =>
    list.length > 0 && (
      <div>
        <h4 className="font-semibold">{x(key)}</h4>
        {rows(list)}
      </div>
    );
  return (
    <div className="flex flex-col gap-3">
      {titled("sections.attacks", attacks)}
      {titled("sections.spells", spells)}
      {titled("sections.features", features)}
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
          {x("sections.basics")}
        </summary>
        {rows(basics)}
      </details>
    </div>
  );
}

function Row({
  option,
  group,
  help,
  play,
  marks,
}: RowProps & { option: TurnOption }) {
  const x = useTurnText();
  const names = useNames();
  const panel = useTermPanel();

  const basicKey = option.kind === "basic" ? option.key : undefined;
  const base =
    option.key === "unarmed"
      ? x("names.unarmed")
      : basicKey
        ? x(`basic.${basicKey}.name` as TurnTextKey)
        : (option.name ?? "");
  const name = option.id.startsWith("offhand:")
    ? x("names.offhand", { name: base })
    : option.id.endsWith(":throw")
      ? x("names.throw", { name: base })
      : option.id.endsWith(":hit")
        ? x("names.hit", { name: base })
        : base;

  const explanation = basicKey
    ? [x(`basic.${basicKey}.text` as TurnTextKey)]
    : option.key === "unarmed" || option.key === "offhand"
      ? [x(`basic.${option.key}`)]
      : (option.text?.split("\n\n") ?? []);

  const notes = option.notes.map((note) =>
    note.startsWith("mastery-")
      ? x("mastery", { name: names.mastery(note.slice("mastery-".length)) })
      : x(`notes.${note}` as TurnTextKey),
  );

  const { resource, slot, quantity } = option.cost ?? {};
  // rule/lanzar-conjuros: one spell slot per turn.
  const slotUsed =
    marks.spent.has("slot") && (group === "action" || group === "bonus");
  const reason =
    option.unavailable ??
    (slotUsed && slot && !(resource && resource.left > 0)
      ? "slot-used"
      : undefined);

  async function spend(kind: "resource" | "slot") {
    const done = await play.run(
      kind === "slot"
        ? { type: "slot", delta: 1 }
        : { type: "resource", id: resource!.id, delta: 1 },
    );
    if (!done) return;
    if (kind === "slot") marks.mark("slot", true);
    if (spendable(group)) marks.mark(group, true);
  }

  const disadvantaged = (roll: TurnRoll) => {
    const has = (key: Help["warnings"][number]["key"]) =>
      help.warnings.some((w) => w.key === key);
    if (roll.purpose === "attack") {
      return (
        (option.notes.includes("heavy-disadvantage") ||
          has("attack-disadvantage")) &&
        !has("attack-advantage")
      );
    }
    return (
      roll.purpose === "check" &&
      (has("check-disadvantage") ||
        option.notes.includes("stealth-disadvantage"))
    );
  };

  return (
    <li
      aria-label={name}
      className={`flex flex-col gap-1 py-2 ${reason ? "text-muted-foreground" : ""}`}
    >
      <details>
        <summary className="min-h-11 cursor-pointer content-center font-medium">
          {name}
        </summary>
        <div className="flex flex-col gap-2 pb-2 text-sm">
          {explanation.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
          {notes.map((note) => (
            <p key={note} className="text-muted-foreground">
              {note}
            </p>
          ))}
          {option.damageType && (
            <p>{x("damageType", { type: names.damage(option.damageType) })}</p>
          )}
          {option.range && <p>{x("range", { range: option.range })}</p>}
          {option.ref && panel && (
            <Button
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => panel.open(option.ref!)}
            >
              {x("buttons.manual")}
            </Button>
          )}
        </div>
      </details>

      {reason && (
        <p className="text-sm font-medium">{x(`reasons.${reason}`)}</p>
      )}
      {option.distance !== undefined && (
        <p className="text-sm">
          {x("distance", {
            metres: String(option.distance).replace(".", ","),
            squares: Math.floor(option.distance / 1.5),
          })}
        </p>
      )}
      {option.trigger && (
        <p className="text-sm">{x("trigger", { trigger: option.trigger })}</p>
      )}
      {option.save && (
        <p className="text-sm">
          {x("save", {
            abilities: option.save.abilities.map(names.ability).join(x("or")),
            dc: option.save.dc,
          })}
        </p>
      )}
      {quantity !== undefined && (
        <p className="text-sm">{x("quantity", { n: quantity })}</p>
      )}

      {!reason && (
        <div className="flex flex-wrap gap-2">
          {option.rolls.map((roll, i) => (
            <Throw
              key={i}
              roll={roll}
              name={roll.name ?? name}
              disadvantage={disadvantaged(roll)}
              labelled={roll.name !== undefined}
            />
          ))}
          {resource && resource.left > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="min-h-11"
              disabled={play.busy}
              onClick={() => void spend("resource")}
            >
              {x("buttons.spendUse", { left: resource.left })}
            </Button>
          )}
          {slot && slot.left > 0 && !slotUsed && (
            <Button
              variant="outline"
              size="sm"
              className="min-h-11"
              disabled={play.busy}
              onClick={() => void spend("slot")}
            >
              {x("buttons.spendSlot", { left: slot.left })}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

/** One roll of an option: what it is and what will be thrown. */
function Throw({
  roll,
  name,
  disadvantage,
  labelled,
}: {
  roll: TurnRoll;
  name: string;
  disadvantage: boolean;
  /** Several weapons share the option: say which one this is. */
  labelled: boolean;
}) {
  const { t } = useTranslation();
  const x = useTurnText();
  const names = useNames();
  const { check, purpose } = roll;

  const skill = check.kind === "skill" ? names.skill(check.id) : undefined;
  const label =
    skill ??
    (check.kind === "deathSave"
      ? x("buttons.deathSave")
      : purpose === "check"
        ? name
        : x(`buttons.${purpose}`));
  // An attack is read by its bonus; the rest, by its dice.
  const value =
    purpose === "attack" || purpose === "check"
      ? roll.formula.replace(/^1d20/, "") || "+0"
      : roll.formula.replace(/^0\+/, "");
  const title =
    skill ??
    (purpose === "attack"
      ? t("characters.sheet.toHitOf", { name })
      : check.kind === "damage"
        ? t("characters.sheet.damageOf", { name })
        : name);

  return (
    <RollButton
      target={{
        check,
        title,
        dice: roll.formula.replace(/^0\+/, ""),
        disadvantage,
        critical:
          check.kind === "effect" &&
          (purpose === "damage" || purpose === "extra"),
      }}
      shown={value}
      className={`inline-flex min-h-11 items-center gap-1 rounded-md px-3 font-bold tabular-nums ${
        purpose === "attack"
          ? "bg-primary text-primary-foreground hover:bg-primary/90"
          : "bg-secondary text-secondary-foreground hover:bg-border"
      }`}
    >
      {purpose === "attack" && <Dices aria-hidden="true" className="size-4" />}
      {labelled && `${name} · `}
      {label} {value}
    </RollButton>
  );
}
