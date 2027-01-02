import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Backpack, Ellipsis, Sparkles, Star, Swords } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSheetTabText } from "../../i18n/sheetTabs";
import { queryClient } from "../../lib/queryClient";
import { useMediaQuery } from "../../lib/useMediaQuery";
import { RollProvider } from "../dice/RollDialog";
import { HelpProvider } from "../manual/HelpMode";
import { Term } from "../manual/TermPanel";
import { roomsQuery } from "../rooms/api";
import { SheetCombat } from "../combat/SheetCombat";
import { useRoomEvents } from "../rooms/useRoomEvents";
import {
  characterQuery,
  portraitIcons,
  type CharacterSummary,
  type FullCharacter,
} from "./api";
import { BreakdownValue, signed } from "./BreakdownValue";
import { Attacks, DeathSaves } from "./CombatPanels";
import { InventoryPanel, RoomPicker } from "./PlayPanels";
import { SheetHeader } from "./SheetHeader";
import { SheetTabs, type SheetTab } from "./SheetTabs";
import { Label, Section } from "./sheetParts";
import { Abilities, Skills } from "./SkillsPanel";
import { Spells } from "./SpellsPanel";
import { Conditions, LimitedUses } from "./StatusPanels";
import { usePlay } from "./usePlay";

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

function Page({
  children,
  className = "max-w-xl",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <main
      id="main"
      className={`mx-auto flex flex-col gap-5 p-3 sm:p-6 ${className}`}
    >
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

function FullSheet({ character }: { character: FullCharacter }) {
  const { t } = useTranslation();
  const tabName = useSheetTabText();
  const { data, sheet } = character;
  const play = usePlay(character);
  const rooms = useQuery(roomsQuery).data;
  const canHide = rooms?.find((r) => r.id === character.roomId)?.role === "gm";
  const state = data.state;
  const label = (key: string) => t(`characters.sheet.${key as "armorClass"}`);
  const wide = useMediaQuery("(min-width: 64rem)");
  const [chosen, setChosen] = useState("combat");
  const hasSpells = sheet.spellcasting.spells.length > 0;

  const header = (
    <>
      <SheetCombat character={character} play={play} />
      <SheetHeader character={character} play={play} />
    </>
  );
  const conditions = state && <Conditions state={state} play={play} />;
  const uses = <LimitedUses sheet={sheet} state={state} play={play} />;
  const abilities = <Abilities sheet={sheet} />;
  const skills = <Skills sheet={sheet} />;
  const combat = (
    <>
      <DeathSaves character={character} play={play} />
      <Attacks sheet={sheet} />
    </>
  );

  const more = (
    <>
      <Section title={label("features")} term="features">
        {sheet.features.map((f) => (
          <details key={f.key} className="border-t border-border py-2">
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
      <Section title={label("proficiencies")} term="proficiency">
        <dl className="flex flex-col gap-2 text-sm">
          <dt className="font-semibold">
            <Label term="proficiencyBonus">
              {t("characters.sheet.sources.proficiency")}
            </Label>
          </dt>
          <dd>
            <BreakdownValue
              label={label("proficiencyBonus")}
              breakdown={{
                total: sheet.proficiencyBonus,
                parts: [{ value: sheet.proficiencyBonus, source: "base" }],
              }}
              display={signed(sheet.proficiencyBonus)}
              className="text-base font-bold"
            />
          </dd>
          <dt className="font-semibold">
            <Label term="weapons">{label("weapons")}</Label>
          </dt>
          <dd>{sheet.proficiencies.weapons}</dd>
          <dt className="font-semibold">
            <Label term="armorTraining">{label("armor")}</Label>
          </dt>
          <dd>
            {sheet.proficiencies.armor
              .map((a) => t(`characters.sheet.armorKinds.${a as "light"}`))
              .join(", ") || label("none")}
          </dd>
          <dt className="font-semibold">{label("tools")}</dt>
          <dd>{sheet.proficiencies.tools.join(", ") || label("none")}</dd>
          <dt className="font-semibold">
            <Label term="languages">{label("languages")}</Label>
          </dt>
          <dd>{sheet.proficiencies.languages.join(", ")}</dd>
          {sheet.darkvision && (
            <>
              <dt className="font-semibold">
                <Label term="darkvision">{label("darkvision")}</Label>
              </dt>
              <dd>{sheet.darkvision}</dd>
            </>
          )}
          {sheet.resistances.length > 0 && (
            <>
              <dt className="font-semibold">
                <Label term="resistances">{label("resistances")}</Label>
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
        <Section title={label("notes")}>
          <p className="whitespace-pre-wrap">{data.notes}</p>
        </Section>
      )}
      <RoomPicker character={character} play={play} />
    </>
  );

  const spells = hasSpells ? (
    <Spells sheet={sheet} state={state} play={play} />
  ) : null;
  const gear = state && (
    <Section title={label("inventory")} term="equipment">
      <InventoryPanel state={state} play={play} />
    </Section>
  );

  const tab = (
    id: string,
    name: string,
    icon: React.ReactNode,
    content: React.ReactNode,
  ): SheetTab[] => (content ? [{ id, label: name, icon, content }] : []);

  const error = play.error && !wide && (
    <p role="alert" className="text-sm text-danger">
      {play.error}
    </p>
  );

  return (
    <RollProvider characterId={character.id} canHide={canHide}>
      <HelpProvider>
        {wide ? (
          <Page className="max-w-6xl">
            <div
              aria-label={t("characters.sheet.main")}
              role="group"
              className="grid grid-cols-[18rem_minmax(0,1fr)_20rem] items-start gap-4"
            >
              <div className="flex flex-col gap-5">
                {header}
                {conditions}
                {uses}
              </div>
              <SheetTabs
                variant="strip"
                label={tabName("parts")}
                chosen={chosen === "skills" ? "combat" : chosen}
                onChoose={setChosen}
                tabs={[
                  ...tab("combat", tabName("attacks"), <Swords />, combat),
                  ...tab("spells", tabName("spells"), <Sparkles />, spells),
                  ...tab("gear", tabName("gear"), <Backpack />, gear),
                  ...tab("more", tabName("more"), <Ellipsis />, more),
                ]}
              />
              <div className="flex flex-col gap-5">
                {abilities}
                {skills}
              </div>
            </div>
            {play.error && (
              <p role="alert" className="text-sm text-danger">
                {play.error}
              </p>
            )}
          </Page>
        ) : (
          <Page className="max-w-xl pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
            {header}
            {error}
            <SheetTabs
              variant="bar"
              label={tabName("parts")}
              chosen={chosen}
              onChoose={setChosen}
              tabs={[
                ...tab(
                  "combat",
                  tabName("combat"),
                  <Swords />,
                  <>
                    {combat}
                    {conditions}
                    {uses}
                  </>,
                ),
                ...tab(
                  "skills",
                  tabName("skills"),
                  <Star />,
                  <>
                    {abilities}
                    {skills}
                  </>,
                ),
                ...tab("spells", tabName("spells"), <Sparkles />, spells),
                ...tab("gear", tabName("gear"), <Backpack />, gear),
                ...tab("more", tabName("more"), <Ellipsis />, more),
              ]}
            />
          </Page>
        )}
      </HelpProvider>
    </RollProvider>
  );
}
