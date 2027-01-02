import type {
  CombatAction,
  CombatRollRequest,
  GmCombatant,
} from "@role-manager/protocol";
import type { Monster, MonsterEntry } from "@role-manager/system-dnd5e";
import { Button } from "@role-manager/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCombatText } from "../../i18n/combat";
import { signed } from "../characters/BreakdownValue";
import { Term } from "../manual/TermPanel";
import { monsterQuery, sendMonsterRoll } from "./api";
import { AttackPanel } from "./AttackPanel";

type Request = Omit<CombatRollRequest, "requestId">;

const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"] as const;
const SECTIONS = [
  "actions",
  "bonusActions",
  "reactions",
  "legendary",
  "traits",
] as const;

const doubled = (formula: string) =>
  formula.replace(/(\d+)d/g, (_, n: string) => `${Number(n) * 2}d`);

/** What a creature can do, with its dice one tap away. Only the game master sees it. */
export function StatBlock({
  roomId,
  monsterId,
  combatantId,
  others,
  hiddenRolls,
  run,
}: {
  roomId: string;
  monsterId: string;
  combatantId: string;
  /** Everyone else in the combat, to attack. */
  others: GmCombatant[];
  hiddenRolls: boolean;
  run(action: CombatAction): Promise<boolean>;
}) {
  const { t } = useTranslation();
  const c = useCombatText();
  const monster = useQuery(monsterQuery(roomId, monsterId)).data;
  const [result, setResult] = useState<string>();
  /** The attack being made, by section and place. */
  const [attacking, setAttacking] = useState<string>();

  if (!monster) return <p role="status">{c("block.loading")}</p>;

  async function roll(what: string, asked: Request["roll"]) {
    setResult(undefined);
    const answer = await sendMonsterRoll(roomId, {
      combatantId,
      roll: asked,
      hidden: hiddenRolls,
    });
    const made = answer.data;
    if (!made) return setResult(c("gm.failed"));
    const natural =
      made.natural === 20
        ? ` · ${t("dice.natural20")}`
        : made.natural === 1
          ? ` · ${t("dice.natural1")}`
          : "";
    setResult(
      c("rolled", {
        name: what,
        what: made.formula,
        total: made.total,
      }) + natural,
    );
  }

  /** The dice of an entry, one by one. */
  function diceOf(
    section: (typeof SECTIONS)[number],
    index: number,
    entry: MonsterEntry,
  ) {
    const attack = entry.attack;
    return (
      <>
        {attack !== undefined && (
          <Button
            variant="secondary"
            aria-label={`${entry.name}: ${c("block.onlyAttack", { bonus: signed(attack) })}`}
            onClick={() =>
              void roll(entry.name, { kind: "attack", section, index })
            }
          >
            {c("block.onlyAttack", { bonus: signed(attack) })}
          </Button>
        )}
        {entry.damage?.flatMap((damage, option) =>
          // Only an attack can be a critical hit.
          (attack === undefined ? [false] : [false, true]).map((critical) => {
            const label = c(critical ? "block.critical" : "block.damage", {
              formula: critical ? doubled(damage.formula) : damage.formula,
            });
            return (
              <Button
                key={`${option}-${critical}`}
                variant="secondary"
                aria-label={`${entry.name}: ${label} ${damage.types.join(", ")}`}
                onClick={() =>
                  void roll(entry.name, {
                    kind: "damage",
                    section,
                    index,
                    option,
                    critical,
                  })
                }
              >
                {label}
              </Button>
            );
          }),
        )}
      </>
    );
  }

  const list = (section: (typeof SECTIONS)[number]): MonsterEntry[] =>
    section === "legendary"
      ? ((monster as Monster).legendary?.actions ?? [])
      : monster[section];

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-3">
      <p className="text-sm text-muted-foreground">
        {monster.kind} ·{" "}
        <Term entry="term/valor-de-desafio">VD {monster.challenge}</Term> ·{" "}
        {c("block.speed", { speed: monster.speed })}
      </p>
      {(["vulnerabilities", "resistances", "immunities"] as const).map(
        (key) =>
          monster[key] && (
            <p key={key} className="text-sm">
              {c(`block.${key}`, { text: monster[key] })}
            </p>
          ),
      )}

      <div className="flex flex-col gap-1">
        <h4 className="text-sm font-semibold">
          <Term entry="term/tirada-de-salvacion">{c("block.saves")}</Term>
        </h4>
        <div className="grid grid-cols-3 gap-1">
          {ABILITIES.map((ability) => {
            const name = c(`block.abilities.${ability}`);
            const what = c("block.save", { ability: name });
            const bonus = signed(monster.abilities[ability].save);
            return (
              <Button
                key={ability}
                variant="secondary"
                aria-label={`${what} ${bonus}`}
                onClick={() => void roll(what, { kind: "save", ability })}
              >
                {name} {bonus}
              </Button>
            );
          })}
        </div>
      </div>

      <p
        role="status"
        className={
          result
            ? "sticky bottom-0 rounded-lg border-2 border-primary bg-card px-3 py-2 font-bold"
            : "sr-only"
        }
      >
        {result}
      </p>

      {SECTIONS.map((section) => {
        const entries = list(section);
        if (entries.length === 0) return null;
        return (
          <section key={section} className="flex flex-col gap-2">
            <h4 className="font-semibold">{c(`block.${section}`)}</h4>
            {section === "legendary" && (
              <p className="text-sm">{monster.legendary!.intro}</p>
            )}
            {entries.map((entry, index) => (
              <div key={entry.name} className="flex flex-col gap-1">
                <p className="whitespace-pre-wrap text-sm">
                  <strong>{entry.name}.</strong> {entry.text}
                </p>
                {entry.attack === undefined ? (
                  <div className="flex flex-wrap gap-2 empty:hidden">
                    {diceOf(section, index, entry)}
                  </div>
                ) : (
                  <>
                    <Button
                      className="self-start"
                      aria-expanded={attacking === `${section}-${index}`}
                      aria-label={`${entry.name}: ${c("block.attack", { bonus: signed(entry.attack) })}`}
                      onClick={() =>
                        setAttacking((now) =>
                          now === `${section}-${index}`
                            ? undefined
                            : `${section}-${index}`,
                        )
                      }
                    >
                      {c("block.attack", { bonus: signed(entry.attack) })}
                    </Button>
                    {attacking === `${section}-${index}` && (
                      <>
                        <AttackPanel
                          roomId={roomId}
                          combatantId={combatantId}
                          section={section}
                          index={index}
                          entry={entry}
                          others={others}
                          hiddenRolls={hiddenRolls}
                          run={run}
                        />
                        <details>
                          <summary className="min-h-11 cursor-pointer py-3 text-sm">
                            {c("block.loose")}
                          </summary>
                          <div className="flex flex-wrap gap-2">
                            {diceOf(section, index, entry)}
                          </div>
                        </details>
                      </>
                    )}
                  </>
                )}
              </div>
            ))}
          </section>
        );
      })}
      <p className="text-xs text-muted-foreground">
        {c("block.page", { page: monster.page })}
      </p>
    </div>
  );
}
