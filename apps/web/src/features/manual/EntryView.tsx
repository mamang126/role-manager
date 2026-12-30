import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  allEntriesQuery,
  vocabularyQuery,
  type Entry,
  type EntrySummary,
  type Vocabulary,
} from "./api";
import { EntryLink, RichText } from "./RichText";
import { Term } from "./TermPanel";

type Localized = Record<string, string>;
/** A label, its value and, if the glossary explains the label, the entry to open on tap. */
type Row = [label: string, value: React.ReactNode, term?: string];

/** Spanish text of a localized field. */
const es = (value: Localized | undefined) => value?.es;

function Facts({ rows }: { rows: (Row | false | undefined | "")[] }) {
  const shown = rows.filter((r): r is Row => Array.isArray(r) && r[1] !== "");
  if (shown.length === 0) return null;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      {shown.map(([label, value, term]) => (
        <div key={label} className="contents">
          <dt className="font-semibold">
            {term ? <Term entry={term}>{label}</Term> : label}
          </dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Named({
  title,
  text,
  refs,
}: {
  title: string;
  text: Localized;
  refs: readonly string[];
}) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-lg font-semibold">{title}</h3>
      <RichText refs={refs} text={es(text) ?? ""} />
    </section>
  );
}

const lower = (s: string | undefined) => s?.toLowerCase() ?? "";

/** The body of an entry, laid out by its type. */
export function EntryView({ entry }: { entry: Entry }) {
  const { t } = useTranslation();
  const vocabulary = useQuery(vocabularyQuery).data?.data;
  const all = useQuery(allEntriesQuery).data?.data ?? [];
  const nameOf = (type: string, id: string) =>
    all.find((s) => s.type === type && s.id === id)?.name ?? id;
  const v = (group: keyof Vocabulary, id: string) =>
    vocabulary?.[group][id] ?? id;

  const body = (() => {
    switch (entry.type) {
      case "spell": {
        const school = lower(v("schools", entry.school));
        return (
          <>
            <p className="italic">
              {entry.level === 0
                ? t("manual.detail.cantrip", { school })
                : t("manual.detail.spellLevel", {
                    level: entry.level,
                    school: school.charAt(0).toUpperCase() + school.slice(1),
                  })}
            </p>
            <Facts
              rows={[
                [t("manual.detail.castingTime"), es(entry.castingTime)],
                [t("manual.detail.range"), es(entry.range), "term/alcance"],
                [
                  t("manual.detail.components"),
                  [
                    entry.components.verbal && t("manual.detail.verbal"),
                    entry.components.somatic && t("manual.detail.somatic"),
                    entry.components.material &&
                      `${t("manual.detail.material")} (${es(entry.components.material)})`,
                  ]
                    .filter(Boolean)
                    .join(", "),
                ],
                [
                  t("manual.detail.duration"),
                  <>
                    {es(entry.duration)}
                    {entry.concentration && (
                      <>
                        {" · "}
                        <Term entry="term/concentracion">
                          {t("manual.detail.concentration")}
                        </Term>
                      </>
                    )}
                    {entry.ritual && (
                      <>
                        {" · "}
                        <Term entry="term/ritual">
                          {t("manual.detail.ritual")}
                        </Term>
                      </>
                    )}
                  </>,
                ],
                [
                  t("manual.detail.classes"),
                  <ClassLinks key="c" ids={entry.classes} all={all} />,
                ],
              ]}
            />
            <RichText refs={entry.refs} text={entry.text.es} />
            {entry.higherLevels && (
              <Section title={t("manual.detail.higherLevels")}>
                <RichText refs={entry.refs} text={entry.higherLevels.es} />
              </Section>
            )}
          </>
        );
      }
      case "class":
        return (
          <>
            {entry.text && <RichText refs={entry.refs} text={entry.text.es} />}
            <Facts
              rows={[
                [
                  t("manual.detail.hitDie"),
                  `d${entry.hitDie}`,
                  "term/dados-de-puntos-de-golpe",
                ],
                [
                  t("manual.detail.primaryAbility"),
                  es(entry.primaryAbilityText),
                ],
                [
                  t("manual.detail.savingThrows"),
                  entry.savingThrows.map((a) => v("abilities", a)).join(", "),
                  "term/tirada-de-salvacion",
                ],
                [
                  t("manual.detail.skills"),
                  entry.skillChoices.from.length > 0
                    ? t("manual.detail.skillChoices", {
                        count: entry.skillChoices.count,
                        list: entry.skillChoices.from
                          .map((s) => v("skills", s))
                          .join(", "),
                      })
                    : t("manual.detail.skillChoicesAny", {
                        count: entry.skillChoices.count,
                      }),
                  "term/habilidad",
                ],
                [t("manual.detail.weapons"), es(entry.weaponText)],
                [
                  t("manual.detail.armor"),
                  es(entry.armorText),
                  "term/entrenamiento-con-armaduras",
                ],
                [t("manual.detail.tools"), es(entry.toolText) ?? ""],
              ]}
            />
            <Section title={t("manual.detail.startingEquipment")}>
              <ul className="space-y-1">
                {entry.startingEquipment.map((o) => (
                  <li key={o.option}>
                    <strong>
                      {t("manual.detail.option", { option: o.option })}:
                    </strong>{" "}
                    {o.text.es}
                  </li>
                ))}
              </ul>
            </Section>
            {entry.features.map((f) => (
              <Named
                refs={entry.refs}
                key={f.id}
                title={`${f.name.es} (${t("manual.detail.features", { level: f.level })})`}
                text={f.text}
              />
            ))}
          </>
        );
      case "species":
        return (
          <>
            {entry.text && <RichText refs={entry.refs} text={entry.text.es} />}
            <Facts
              rows={[
                [
                  t("manual.detail.creatureType"),
                  es(entry.creatureType),
                  "term/tipo-de-criatura",
                ],
                [t("manual.detail.size"), es(entry.size), "term/tamano"],
                [t("manual.detail.speed"), es(entry.speed), "term/velocidad"],
              ]}
            />
            <Section title={t("manual.detail.traits")}>
              {entry.traits.map((trait) => (
                <Named
                  key={trait.id}
                  refs={entry.refs}
                  title={trait.name.es}
                  text={trait.text}
                />
              ))}
            </Section>
          </>
        );
      case "background":
        return (
          <>
            {entry.text && <RichText refs={entry.refs} text={entry.text.es} />}
            <Facts
              rows={[
                [
                  t("manual.detail.abilityScores"),
                  entry.abilityScores.map((a) => v("abilities", a)).join(", "),
                ],
                [
                  t("manual.detail.feat"),
                  <EntryLink
                    key="f"
                    type="feat"
                    id={entry.feat.split("/")[1] ?? ""}
                  >
                    {nameOf("feat", entry.feat.split("/")[1] ?? "")}
                  </EntryLink>,
                ],
                [
                  t("manual.detail.skills"),
                  entry.skills.map((s) => v("skills", s)).join(", "),
                  "term/habilidad",
                ],
                [t("manual.detail.tool"), es(entry.tool) ?? ""],
              ]}
            />
            <Section title={t("manual.detail.startingEquipment")}>
              <ul className="space-y-1">
                {entry.equipment.map((o) => (
                  <li key={o.option}>
                    <strong>
                      {t("manual.detail.option", { option: o.option })}:
                    </strong>{" "}
                    {o.text.es}
                  </li>
                ))}
              </ul>
            </Section>
          </>
        );
      case "feat":
        return (
          <>
            <Facts
              rows={[
                [
                  t("manual.detail.category"),
                  t(`manual.featCategories.${featCategory(entry.category)}`),
                ],
                [t("manual.detail.prerequisite"), es(entry.prerequisite) ?? ""],
              ]}
            />
            <RichText refs={entry.refs} text={entry.text.es} />
          </>
        );
      case "equipment":
        return (
          <>
            <Facts rows={equipmentRows(entry, t, v)} />
            {entry.text && <RichText refs={entry.refs} text={entry.text.es} />}
          </>
        );
      default:
        return <RichText refs={entry.refs} text={entry.text.es} />;
    }
  })();

  const seeAlso = entry.refs
    .map((ref) => ref.split("/") as [string, string])
    .filter(([type]) => type !== undefined);

  return (
    <div className="flex flex-col gap-4">
      {body}
      {seeAlso.length > 0 && (
        <Section title={t("manual.seeAlso")}>
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {seeAlso.map(([type, id]) => (
              <li key={`${type}/${id}`}>
                <EntryLink type={type} id={id}>
                  {nameOf(type, id)}
                </EntryLink>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

function featCategory(category: string) {
  return (
    ["origin", "general", "fighting-style", "epic-boon"].includes(category)
      ? category
      : "general"
  ) as "origin" | "general" | "fighting-style" | "epic-boon";
}

function ClassLinks({
  ids,
  all,
}: {
  ids: readonly string[];
  all: EntrySummary[];
}) {
  return (
    <span className="flex flex-wrap gap-x-3">
      {ids.map((id) => (
        <EntryLink key={id} type="class" id={id}>
          {all.find((s) => s.type === "class" && s.id === id)?.name ?? id}
        </EntryLink>
      ))}
    </span>
  );
}

type Translate = ReturnType<typeof useTranslation>["t"];

function equipmentRows(
  entry: Extract<Entry, { type: "equipment" }>,
  t: Translate,
  v: (group: keyof Vocabulary, id: string) => string,
): Row[] {
  const cost = entry.cost
    ? `${entry.cost.amount} ${coinName(t, entry.cost.coin)}`
    : es(entry.costText);
  const weight =
    entry.weightKg !== undefined
      ? t("manual.detail.weightValue", {
          value: String(entry.weightKg).replace(".", ","),
        })
      : es(entry.weightText);
  const rows: Row[] = [
    [t("manual.detail.cost"), cost ?? ""],
    [t("manual.detail.weight"), weight ?? ""],
  ];
  if (entry.kind === "weapon") {
    rows.unshift(
      [
        t("manual.detail.category"),
        `${entry.category === "simple" ? t("manual.detail.weaponSimple") : t("manual.detail.weaponMartial")} · ${entry.melee ? t("manual.detail.melee") : t("manual.detail.ranged")}`,
      ],
      [
        t("manual.detail.damage"),
        `${entry.damage.dice} ${lower(v("damageTypes", entry.damage.type))}`,
        "term/dano",
      ],
      [t("manual.detail.properties"), es(entry.propertiesText) ?? ""],
      [t("manual.detail.mastery"), v("mastery", entry.mastery ?? "")],
    );
  } else if (entry.kind === "armor") {
    const category = {
      light: "armorLight",
      medium: "armorMedium",
      heavy: "armorHeavy",
      shield: "armorShield",
    } as const;
    rows.unshift(
      [
        t("manual.detail.category"),
        t(`manual.detail.${category[entry.category]}`),
      ],
      [
        t("manual.detail.armorClass"),
        entry.armorClass,
        "term/clase-de-armadura",
      ],
      [
        t("manual.detail.strength"),
        entry.strength !== undefined ? String(entry.strength) : "",
      ],
      [
        t("manual.detail.stealth"),
        entry.stealthDisadvantage
          ? t("manual.detail.stealthDisadvantage")
          : t("manual.detail.stealthNormal"),
      ],
    );
  }
  return rows;
}

const COIN_KEYS = {
  cp: "manual.coins.cp",
  sp: "manual.coins.sp",
  ep: "manual.coins.ep",
  gp: "manual.coins.gp",
  pp: "manual.coins.pp",
} as const;

/** One `t` call per coin: a template key over the whole translation tree is too deep for TypeScript. */
function coinName(t: Translate, coin: keyof typeof COIN_KEYS): string {
  return t(COIN_KEYS[coin]);
}
