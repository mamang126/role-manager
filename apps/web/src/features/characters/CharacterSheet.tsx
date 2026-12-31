import type { Sheet } from "@role-manager/system-dnd5e";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useSheetTabText } from "../../i18n/sheetTabs";
import { Term } from "../manual/TermPanel";
import {
  characterQuery,
  portraitIcons,
  type CharacterSummary,
  type FullCharacter,
} from "./api";
import { BreakdownValue, signed } from "./BreakdownValue";
import { queryClient } from "../../lib/queryClient";
import { useRoomEvents } from "../rooms/useRoomEvents";
import { roomsQuery } from "../rooms/api";
import { DiceButton } from "../dice/DiceButton";
import { RollProvider } from "../dice/RollDialog";
import { useNames } from "./labels";
import {
  ConditionsPanel,
  HealthPanel,
  InventoryPanel,
  RoomPicker,
  Uses,
} from "./PlayPanels";
import { SHEET_TERMS } from "./terms";
import { SheetTabs } from "./SheetTabs";
import { usePlay, type Play } from "./usePlay";

export function CharacterPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const result = useQuery({
    ...characterQuery(id),
    staleTime: 0,
    refetchOnMount: "always",
  });
  const character = result.data?.data;

  // The sheet follows what the game master or another device changes.
  const refresh = () =>
    void queryClient.invalidateQueries({
      queryKey: characterQuery(id).queryKey,
    });
  useRoomEvents(
    character?.access === "full" ? character.roomId : undefined,
    (event) => {
      if (event.type === "character.changed" && event.characterId === id) {
        refresh();
      }
    },
    refresh,
  );

  if (result.isPending) {
    return (
      <Page>
        <p role="status">{t("common.loading")}</p>
      </Page>
    );
  }
  if (!character) {
    return (
      <Page>
        <p role="alert">{t("common.notFound")}</p>
        <Link to="/characters" className="underline">
          {t("common.back")}
        </Link>
      </Page>
    );
  }
  if (character.access === "summary") return <Summary of={character} />;
  if (character.status === "draft") {
    return (
      <Page>
        <p>{t("characters.sheet.unfinished")}</p>
        <Link to="/characters/$id/edit" params={{ id }} className="underline">
          {t("characters.continue")}
        </Link>
      </Page>
    );
  }
  return <FullSheet character={character} />;
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main id="main" className="mx-auto flex max-w-xl flex-col gap-5 p-3 sm:p-6">
      {children}
    </main>
  );
}

function Summary({ of }: { of: CharacterSummary }) {
  const { t } = useTranslation();
  return (
    <Page>
      <h1 className="text-2xl font-bold">
        <span aria-hidden="true">{portraitIcons[of.portrait]} </span>
        {of.name}
      </h1>
      <p>
        {of.className} · {t(`characters.health.${of.health}`)}
      </p>
    </Page>
  );
}

/** A label that opens its explanation when the manual has one. */
function Label({
  term,
  children,
}: {
  term: string;
  children: React.ReactNode;
}) {
  const entry = SHEET_TERMS[term];
  return entry ? <Term entry={entry}>{children}</Term> : <>{children}</>;
}

function Section({
  emoji,
  title,
  term,
  open = true,
  children,
}: {
  /** Tells the sections apart at a glance; not read aloud. */
  emoji: string;
  title: string;
  term?: string;
  open?: boolean;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <details open={open} className="rounded-md border border-border">
      <summary className="min-h-11 cursor-pointer px-3 py-2 text-lg font-semibold">
        <h2 className="inline">
          <span aria-hidden="true">{emoji} </span>
          {title}
        </h2>
      </summary>
      <div className="flex flex-col gap-3 px-3 pb-3">
        {term && SHEET_TERMS[term] && (
          <p className="text-sm">
            <Label term={term}>
              {t("characters.sheet.explain", { what: title.toLowerCase() })}
            </Label>
          </p>
        )}
        {children}
      </div>
    </details>
  );
}

function Stat({
  term,
  label,
  children,
}: {
  term: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-1 text-center">
      {children}
      <span className="text-xs">
        <Label term={term}>{label}</Label>
      </span>
    </div>
  );
}

const metres = (n: number) => `${String(n).replace(".", ",")} m`;

function FullSheet({ character }: { character: FullCharacter }) {
  const { t } = useTranslation();
  const names = useNames();
  const tabName = useSheetTabText();
  const { data, sheet } = character;
  const play = usePlay(character);
  const rooms = useQuery(roomsQuery).data;
  const canHide = rooms?.find((r) => r.id === character.roomId)?.role === "gm";
  const dice = (bonus: number) => (bonus ? `1d20 ${signed(bonus)}` : "1d20");
  const stealthPenalty = sheet.warnings.includes("stealth-disadvantage");
  const state = data.state;
  const current = Math.max(0, sheet.hitPoints.total - (state?.damage ?? 0));
  const label = (key: string) => t(`characters.sheet.${key as "armorClass"}`);

  return (
    <RollProvider characterId={character.id} canHide={canHide}>
      <Page>
        <header className="flex items-center gap-3">
          <span aria-hidden="true" className="text-4xl">
            {portraitIcons[data.portrait]}
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold">{data.name}</h1>
            <p className="text-sm text-muted-foreground">
              {(
                [
                  ["species", data.choices.speciesId, sheet.speciesName],
                  ["class", data.choices.classId, sheet.className],
                  [
                    "background",
                    data.choices.backgroundId,
                    sheet.backgroundName,
                  ],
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
              <Label term="level">
                {t("characters.sheet.level", { n: 1 })}
              </Label>
            </p>
          </div>
        </header>

        {/* What is used most at the table goes first. */}
        <section
          aria-label={t("characters.sheet.main")}
          className="grid grid-cols-3 gap-3"
        >
          <Stat term="hitPoints" label={label("hitPoints")}>
            <BreakdownValue
              label={label("hitPoints")}
              breakdown={sheet.hitPoints}
              display={`${current} / ${sheet.hitPoints.total}`}
            />
          </Stat>
          <Stat term="armorClass" label={label("armorClass")}>
            <BreakdownValue
              label={label("armorClass")}
              breakdown={sheet.armorClass}
            />
          </Stat>
          <Stat term="initiative" label={label("initiative")}>
            <BreakdownValue
              label={label("initiative")}
              breakdown={sheet.initiative}
              display={signed(sheet.initiative.total)}
            />
            <DiceButton
              check={{ kind: "initiative" }}
              title={label("initiative")}
              dice={dice(sheet.initiative.total)}
            />
          </Stat>
          <Stat term="speed" label={label("speed")}>
            <BreakdownValue
              label={label("speed")}
              breakdown={sheet.speed}
              display={metres(sheet.speed.total)}
            />
          </Stat>
          <Stat term="passivePerception" label={label("passivePerception")}>
            <BreakdownValue
              label={label("passivePerception")}
              breakdown={sheet.passivePerception}
            />
          </Stat>
          <Stat term="proficiencyBonus" label={label("proficiencyBonus")}>
            <BreakdownValue
              label={label("proficiencyBonus")}
              breakdown={{
                total: sheet.proficiencyBonus,
                parts: [{ value: sheet.proficiencyBonus, source: "base" }],
              }}
              display={signed(sheet.proficiencyBonus)}
            />
          </Stat>
        </section>

        {sheet.warnings.length > 0 && (
          <ul className="rounded-md border border-danger p-3 text-sm">
            {sheet.warnings.map((w) => (
              <li key={w}>
                {t(`characters.sheet.warnings.${w as "armor-untrained"}`)}
              </li>
            ))}
          </ul>
        )}

        <SheetTabs
          label={tabName("parts")}
          tabs={[
            {
              id: "combat",
              emoji: "⚔️",
              label: tabName("combat"),
              content: (
                <>
                  {state && <HealthPanel character={character} play={play} />}
                  <Attacks sheet={sheet} />
                  <Resources sheet={sheet} state={state} play={play} />
                  {state && (
                    <Section
                      emoji="🌀"
                      title={t("characters.play.conditions")}
                      term="conditions"
                      open={false}
                    >
                      <ConditionsPanel state={state} play={play} />
                    </Section>
                  )}
                </>
              ),
            },
            {
              id: "skills",
              emoji: "🎯",
              label: tabName("skills"),
              content: (
                <>
                  <Section
                    emoji="💪"
                    title={label("abilities")}
                    term="abilities"
                  >
                    <ul className="grid grid-cols-2 gap-2">
                      {Object.entries(sheet.abilities).map(([id, ability]) => {
                        const save = sheet.saves[id as keyof Sheet["saves"]];
                        const name = names.ability(id);
                        return (
                          <li
                            key={id}
                            className="flex flex-col items-center gap-1 rounded-md border border-border p-2"
                          >
                            <span className="text-sm font-semibold">
                              {name}
                            </span>
                            <span className="flex items-center gap-1">
                              <BreakdownValue
                                label={name}
                                breakdown={ability.score}
                                display={signed(ability.modifier)}
                              />
                              <DiceButton
                                check={{ kind: "ability", id: id as "str" }}
                                title={name}
                                dice={dice(ability.modifier)}
                              />
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {t("characters.sheet.score", {
                                n: ability.score.total,
                              })}
                            </span>
                            <span className="flex items-center gap-1 text-xs">
                              <Label term="save">{label("save")}</Label>
                              {save.proficient && (
                                <span title={label("proficient")}>●</span>
                              )}
                              <BreakdownValue
                                label={t("characters.sheet.saveOf", {
                                  ability: name,
                                })}
                                breakdown={save.value}
                                display={signed(save.value.total)}
                                className="text-base font-bold"
                              />
                              <DiceButton
                                check={{ kind: "save", id: id as "str" }}
                                title={t("characters.sheet.saveOf", {
                                  ability: name,
                                })}
                                dice={dice(save.value.total)}
                              />
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </Section>
                  <Section emoji="🎯" title={label("skills")} term="skills">
                    <p className="text-sm text-muted-foreground">
                      {t("characters.sheet.skillsLegend")}
                    </p>
                    <ul className="flex flex-col">
                      {sheet.skills.map((skill) => (
                        <li
                          key={skill.id}
                          className="flex items-center justify-between gap-2 border-t border-border py-1"
                        >
                          <span>
                            {names.skill(skill.id)}
                            <span className="text-xs text-muted-foreground">
                              {" "}
                              ({names.ability(skill.ability)})
                            </span>
                            {skill.proficient && (
                              <span
                                className="ml-1"
                                title={label(
                                  skill.expertise ? "expertise" : "proficient",
                                )}
                              >
                                {skill.expertise ? "●●" : "●"}
                                <span className="sr-only">
                                  {label(
                                    skill.expertise
                                      ? "expertise"
                                      : "proficient",
                                  )}
                                </span>
                              </span>
                            )}
                          </span>
                          <span className="flex items-center gap-1">
                            <BreakdownValue
                              label={names.skill(skill.id)}
                              breakdown={skill.value}
                              display={signed(skill.value.total)}
                              className="text-base font-bold"
                            />
                            <DiceButton
                              check={{ kind: "skill", id: skill.id }}
                              title={names.skill(skill.id)}
                              dice={dice(skill.value.total)}
                              disadvantage={
                                stealthPenalty && skill.id === "stealth"
                              }
                            />
                          </span>
                        </li>
                      ))}
                    </ul>
                  </Section>
                </>
              ),
            },
            ...(sheet.spellcasting.spells.length > 0
              ? [
                  {
                    id: "spells",
                    emoji: "✨",
                    label: tabName("spells"),
                    content: <Spells sheet={sheet} state={state} play={play} />,
                  },
                ]
              : []),
            ...(state
              ? [
                  {
                    id: "gear",
                    emoji: "🎒",
                    label: tabName("gear"),
                    content: (
                      <Section
                        emoji="🎒"
                        title={label("inventory")}
                        term="equipment"
                      >
                        <InventoryPanel state={state} play={play} />
                      </Section>
                    ),
                  },
                ]
              : []),
            {
              id: "more",
              emoji: "📜",
              label: tabName("more"),
              content: (
                <>
                  <Section emoji="⭐" title={label("features")} term="features">
                    {sheet.features.map((f) => (
                      <details
                        key={f.key}
                        className="border-t border-border py-2"
                      >
                        <summary className="min-h-11 cursor-pointer font-medium">
                          {f.name}
                        </summary>
                        {f.text.split("\n\n").map((p, i) => (
                          <p key={i} className="mt-2 text-sm">
                            {p}
                          </p>
                        ))}
                        <p className="mt-2 text-sm">
                          <Term entry={f.ref}>{t("characters.more")}</Term>
                        </p>
                      </details>
                    ))}
                  </Section>
                  <Section
                    emoji="🧰"
                    title={label("proficiencies")}
                    term="proficiency"
                  >
                    <dl className="flex flex-col gap-2 text-sm">
                      <dt className="font-semibold">
                        <Label term="weapons">{label("weapons")}</Label>
                      </dt>
                      <dd>{sheet.proficiencies.weapons}</dd>
                      <dt className="font-semibold">
                        <Label term="armorTraining">{label("armor")}</Label>
                      </dt>
                      <dd>
                        {sheet.proficiencies.armor
                          .map((a) =>
                            t(`characters.sheet.armorKinds.${a as "light"}`),
                          )
                          .join(", ") || label("none")}
                      </dd>
                      <dt className="font-semibold">{label("tools")}</dt>
                      <dd>
                        {sheet.proficiencies.tools.join(", ") || label("none")}
                      </dd>
                      <dt className="font-semibold">
                        <Label term="languages">{label("languages")}</Label>
                      </dt>
                      <dd>{sheet.proficiencies.languages.join(", ")}</dd>
                      {sheet.darkvision && (
                        <>
                          <dt className="font-semibold">
                            <Label term="darkvision">
                              {label("darkvision")}
                            </Label>
                          </dt>
                          <dd>{sheet.darkvision}</dd>
                        </>
                      )}
                      {sheet.resistances.length > 0 && (
                        <>
                          <dt className="font-semibold">
                            <Label term="resistances">
                              {label("resistances")}
                            </Label>
                          </dt>
                          <dd>{sheet.resistances.join(", ")}</dd>
                        </>
                      )}
                      <dt className="font-semibold">
                        <Label term="hitDice">{label("hitDice")}</Label>
                      </dt>
                      <dd>
                        {1 - (state?.hitDiceUsed ?? 0)} / 1 (d{sheet.hitDie})
                      </dd>
                    </dl>
                  </Section>
                  {data.notes && (
                    <Section emoji="📝" title={label("notes")}>
                      <p className="whitespace-pre-wrap">{data.notes}</p>
                    </Section>
                  )}
                </>
              ),
            },
          ]}
        />

        <RoomPicker character={character} play={play} />
      </Page>
    </RollProvider>
  );
}

function Attacks({ sheet }: { sheet: Sheet }) {
  const { t } = useTranslation();
  const damageTypes = useNames().damage;
  return (
    <Section emoji="⚔️" title={t("characters.sheet.attacks")} term="attacks">
      <ul className="flex flex-col gap-2">
        {sheet.attacks.map((a) => {
          const name = a.name || t("characters.sheet.unarmed");
          const bonus = a.damage.bonus.total;
          const damage = a.damage.dice
            ? `${a.damage.dice}${bonus ? ` ${signed(bonus)}` : ""}`
            : String(bonus);
          return (
            <li
              key={a.id}
              className="flex flex-col gap-1 rounded-md border border-border p-2"
            >
              <span className="font-semibold">
                {a.id === "unarmed" ? (
                  <Term entry="term/ataque-sin-armas">{name}</Term>
                ) : (
                  <Term entry={`equipment/${a.id}`}>{name}</Term>
                )}
              </span>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className="flex items-center gap-1">
                  <Label term="toHit">{t("characters.sheet.toHit")}</Label>
                  <BreakdownValue
                    label={t("characters.sheet.toHitOf", { name })}
                    breakdown={a.toHit}
                    display={signed(a.toHit.total)}
                    className="text-base font-bold"
                  />
                  <DiceButton
                    check={{ kind: "attack", id: a.id }}
                    title={t("characters.sheet.toHitOf", { name })}
                    dice={
                      a.toHit.total ? `1d20 ${signed(a.toHit.total)}` : "1d20"
                    }
                    disadvantage={a.notes.includes("heavy-disadvantage")}
                  />
                </span>
                <span className="flex items-center gap-1">
                  <Label term="damage">{t("characters.sheet.damage")}</Label>
                  <BreakdownValue
                    label={t("characters.sheet.damageOf", { name })}
                    breakdown={a.damage.bonus}
                    display={damage}
                    className="text-base font-bold"
                  />
                  <DiceButton
                    check={{ kind: "damage", id: a.id }}
                    title={t("characters.sheet.damageOf", { name })}
                    dice={damage}
                    versatile={a.versatile !== undefined}
                  />
                  {a.damage.type && damageTypes(a.damage.type)}
                </span>
              </div>
              {a.versatile && (
                <p className="text-sm">
                  {t("characters.sheet.versatile", { dice: a.versatile })}
                </p>
              )}
              {a.propertiesText && (
                <p className="text-xs text-muted-foreground">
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
                <p key={note} className="text-xs">
                  {t(`characters.sheet.notesOf.${note as "rage"}`)}
                </p>
              ))}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/** Mastery properties are rules of the manual with the Spanish name as id. */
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

function Spells({
  sheet,
  state,
  play,
}: {
  sheet: Sheet;
  state: FullCharacter["data"]["state"];
  play: Play;
}) {
  const { t } = useTranslation();
  const names = useNames();
  const { spells, slots, byAbility } = sheet.spellcasting;
  if (spells.length === 0) return null;
  return (
    <Section
      emoji="✨"
      title={t("characters.sheet.spells")}
      term="spellcasting"
    >
      {Object.entries(byAbility).map(([ability, values]) => (
        <div
          key={ability}
          className="flex flex-wrap items-center gap-3 text-sm"
        >
          <span className="font-medium">{names.ability(ability)}</span>
          <span className="flex items-center gap-1">
            <Label term="saveDc">{t("characters.sheet.saveDc")}</Label>
            <BreakdownValue
              label={t("characters.sheet.saveDc")}
              breakdown={values.saveDc}
              className="text-base font-bold"
            />
          </span>
          <span className="flex items-center gap-1">
            <Label term="spellAttack">
              {t("characters.sheet.spellAttack")}
            </Label>
            <BreakdownValue
              label={t("characters.sheet.spellAttack")}
              breakdown={values.attack}
              display={signed(values.attack.total)}
              className="text-base font-bold"
            />
            <DiceButton
              check={{ kind: "spellAttack", id: ability as "int" }}
              title={t("characters.sheet.spellAttack")}
              dice={`1d20 ${signed(values.attack.total)}`}
            />
          </span>
        </div>
      ))}
      {slots > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="font-medium">
            <Label term="slots">{t("characters.sheet.slots")}</Label>:{" "}
            {Math.max(0, slots - (state?.slotsUsed ?? 0))} / {slots}
          </p>
          {state && (
            <Uses
              name={t("characters.sheet.slots")}
              left={Math.max(0, slots - state.slotsUsed)}
              max={slots}
              busy={play.busy}
              onDelta={(delta) => void play.run({ type: "slot", delta })}
            />
          )}
        </div>
      )}
      <ul className="flex flex-col">
        {[...spells]
          .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
          .map((s) => (
            <li
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-2"
            >
              <Term entry={`spell/${s.id}`}>{s.name}</Term>
              <span className="text-xs text-muted-foreground">
                {t(`characters.sheet.spellKinds.${s.kind}`)} · {s.from.name}
              </span>
            </li>
          ))}
      </ul>
    </Section>
  );
}

function Resources({
  sheet,
  state,
  play,
}: {
  sheet: Sheet;
  state: FullCharacter["data"]["state"];
  play: Play;
}) {
  const { t } = useTranslation();
  if (sheet.resources.length === 0) return null;
  return (
    <Section emoji="🔋" title={t("characters.sheet.resources")}>
      <ul className="flex flex-col gap-2">
        {sheet.resources.map((r) => {
          const left = Math.max(0, r.max - (state?.used[r.id] ?? 0));
          return (
            <li key={r.id} className="flex flex-col gap-1">
              <span className="font-medium">
                {r.ref ? <Term entry={r.ref}>{r.name}</Term> : r.name}: {left} /{" "}
                {r.max}
              </span>
              <span className="text-xs text-muted-foreground">
                <Label term={r.recharge === "short" ? "shortRest" : "longRest"}>
                  {t(`characters.sheet.recharge.${r.recharge}`)}
                </Label>
              </span>
              {state && (
                <Uses
                  name={r.name}
                  left={left}
                  max={r.max}
                  busy={play.busy}
                  onDelta={(delta) =>
                    void play.run({ type: "resource", id: r.id, delta })
                  }
                />
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
