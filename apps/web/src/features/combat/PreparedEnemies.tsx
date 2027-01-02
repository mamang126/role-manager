import type { CombatAction } from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { ChevronDown, ChevronUp, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { useCombatText } from "../../i18n/combat";
import type { CombatScene } from "./CombatPanel";
import {
  groupPrepared,
  groupSummary,
  type CreatureToken,
  type PreparedGroup,
} from "./prepared";

const icon =
  "grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The enemies left ready on the map: which ones join the fight, and which the table sees.
 * Those where the party has been come ticked.
 */
export function PreparedEnemies({
  scene,
  waiting,
  started,
  run,
}: {
  scene: CombatScene;
  /** Its creature tokens that are in no fight. */
  waiting: CreatureToken[];
  /** Whether there is a combat already: these would be reinforcements. */
  started: boolean;
  run(action: CombatAction): Promise<boolean>;
}) {
  const c = useCombatText();
  // What was ticked or unticked by hand; the rest follows what has been discovered.
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<string[]>([]);
  const [reveal, setReveal] = useState(true);
  // Folded while a fight is on, unless opened by hand.
  const [unfolded, setUnfolded] = useState<boolean>();
  const shown = unfolded ?? !started;

  const groups = groupPrepared(waiting, scene.dungeon);
  const chosen = groups.flatMap((g) =>
    g.tokens.filter((t) => ticked[t.id] ?? g.discovered),
  );
  const chosenIds = new Set(chosen.map((t) => t.id));

  const tick = (tokens: CreatureToken[], on: boolean) =>
    setTicked((now) => ({
      ...now,
      ...Object.fromEntries(tokens.map((t) => [t.id, on])),
    }));

  const nameOf = (g: PreparedGroup) =>
    g.kind === "creature"
      ? groupSummary(g.tokens)
      : g.kind === "room"
        ? g.title
          ? c("prepared.roomTitled", { number: g.number!, title: g.title })
          : c("prepared.room", { number: g.number ?? "" })
        : c(`prepared.${g.kind}`);

  function sight(g: PreparedGroup) {
    const hidden = g.tokens.filter((t) => t.hidden).length;
    if (hidden === g.tokens.length) return c("prepared.hidden");
    if (hidden > 0) return c("prepared.someHidden");
    return c(g.discovered ? "prepared.seen" : "prepared.fog");
  }

  return (
    <details open={shown} className="rounded-xl border border-border">
      <summary
        onClick={(e) => {
          e.preventDefault();
          setUnfolded(!shown);
        }}
        className="min-h-11 cursor-pointer px-3 py-3 text-sm font-semibold"
      >
        {c("prepared.title", { count: waiting.length })}
      </summary>
      <div className="flex flex-col gap-2 p-3 pt-0">
        <ul aria-label={c("prepared.list")} className="flex flex-col gap-1">
          {groups.map((g) => {
            const name = nameOf(g);
            const on = g.tokens.filter((t) => chosenIds.has(t.id)).length;
            const allHidden = g.tokens.every((t) => t.hidden);
            const open = expanded.includes(g.key);
            return (
              <li key={g.key} className="rounded-lg bg-secondary/40">
                <div className="flex items-center gap-1 pr-1">
                  <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 px-2 py-1 text-sm">
                    <input
                      type="checkbox"
                      className="size-5 shrink-0"
                      aria-label={name}
                      checked={on === g.tokens.length}
                      ref={(box) => {
                        if (box) {
                          box.indeterminate = on > 0 && on < g.tokens.length;
                        }
                      }}
                      onChange={(e) => tick(g.tokens, e.target.checked)}
                    />
                    <span className="min-w-0">
                      <span className="block font-semibold">{name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {g.kind === "creature"
                          ? sight(g)
                          : `${groupSummary(g.tokens)} · ${sight(g)}`}
                      </span>
                    </span>
                  </label>
                  <button
                    type="button"
                    aria-label={c(
                      allHidden ? "prepared.show" : "prepared.hide",
                      { name },
                    )}
                    title={c(allHidden ? "prepared.show" : "prepared.hide", {
                      name,
                    })}
                    onClick={() =>
                      scene.setHidden(
                        g.tokens.map((t) => t.id),
                        !allHidden,
                      )
                    }
                    className={icon}
                  >
                    {allHidden ? (
                      <EyeOff aria-hidden="true" className="size-5" />
                    ) : (
                      <Eye aria-hidden="true" className="size-5" />
                    )}
                  </button>
                  {g.tokens.length > 1 && (
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-label={c("prepared.each", { name })}
                      title={c("prepared.each", { name })}
                      onClick={() =>
                        setExpanded((now) =>
                          open
                            ? now.filter((key) => key !== g.key)
                            : [...now, g.key],
                        )
                      }
                      className={icon}
                    >
                      {open ? (
                        <ChevronUp aria-hidden="true" className="size-5" />
                      ) : (
                        <ChevronDown aria-hidden="true" className="size-5" />
                      )}
                    </button>
                  )}
                </div>
                {open && g.tokens.length > 1 && (
                  <ul className="flex flex-col pb-1 pl-7">
                    {g.tokens.map((t) => (
                      <li key={t.id}>
                        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            className="size-5"
                            checked={chosenIds.has(t.id)}
                            onChange={(e) => tick([t], e.target.checked)}
                          />
                          {t.name}
                          {t.hidden && ` · ${c("prepared.hiddenOne")}`}
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
        {scene.dungeon && (
          <p className="text-sm text-muted-foreground">
            {c("prepared.dungeonHelp")}
          </p>
        )}
        {chosen.some((t) => t.hidden) && (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5"
              checked={reveal}
              onChange={(e) => setReveal(e.target.checked)}
            />
            {c("prepared.reveal")}
          </label>
        )}
        <Button
          className="h-auto py-2 whitespace-normal"
          variant={started ? "secondary" : "default"}
          disabled={chosen.length === 0}
          onClick={() =>
            void run({
              type: "addFromScene",
              sceneId: scene.id,
              tokenIds: chosen.map((t) => t.id),
              characters: !started,
              reveal,
            })
          }
        >
          {c(started ? "prepared.join" : "prepared.start", {
            count: chosen.length,
          })}
        </Button>
        {!started && (
          <p className="text-sm text-muted-foreground">
            {c("prepared.startHelp")}
          </p>
        )}
      </div>
    </details>
  );
}
