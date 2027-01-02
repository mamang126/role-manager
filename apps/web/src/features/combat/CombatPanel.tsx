import type { CombatAction, GmCombatView } from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import { useCombatText } from "../../i18n/combat";
import { AddCombatants } from "./AddCombatants";
import { sendCombat } from "./api";
import { CombatantRow } from "./CombatantRow";
import { useCombat } from "./useCombat";

/** The map being prepared, where creatures can be put. */
export interface CombatScene {
  id: string;
  /** The point of the map in the middle of the view. */
  center(): { x: number; y: number };
  /** Its tokens that stand for a creature of the bestiary. */
  creatures: string[];
}

/** A row asked for from outside; `n` tells two requests for the same one apart. */
export interface CombatFocus {
  id: string;
  n: number;
}

/** The game master's combat: whose turn it is, everyone in order and who to add. */
export function CombatPanel({
  roomId,
  scene,
  focus,
}: {
  roomId: string;
  scene?: CombatScene | undefined;
  focus?: CombatFocus | undefined;
}) {
  const c = useCombatText();
  const view = useCombat(roomId);
  const combat: GmCombatView | null = view?.audience === "gm" ? view : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [hiddenRolls, setHiddenRolls] = useState(false);
  const [ending, setEnding] = useState(false);
  const [removeTokens, setRemoveTokens] = useState(true);
  const [reveal, setReveal] = useState(true);

  /** One action at a time: a double tap does not pass two turns. */
  async function run(action: CombatAction): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setError(undefined);
    const result = await sendCombat(roomId, action);
    setBusy(false);
    if (!result.ok) {
      setError(
        c(
          result.error === "conflict"
            ? "gm.changed"
            : result.error === "limit"
              ? "gm.full"
              : "gm.failed",
        ),
      );
    }
    return result.ok;
  }

  const combatants = combat?.combatants ?? [];
  const running = (combat?.round ?? 0) > 0;
  const waiting = combatants.filter((x) => x.initiative === null);
  const turn = { round: combat?.round ?? 0, turnId: combat?.turnId ?? null };
  // The creatures put on this map that are in no fight yet.
  const linked = new Set(combatants.map((x) => x.token?.tokenId));
  const prepared = scene?.creatures.filter((id) => !linked.has(id)).length ?? 0;

  return (
    <div className="flex flex-col gap-4">
      {running && (
        <div className="sticky -top-3 z-10 -mx-3 -mt-3 flex items-center gap-2 border-b border-border bg-card px-3 py-2">
          <h2 className="flex-1 text-lg font-bold">
            {c("round", { round: combat!.round })}
          </h2>
          <Button
            variant="secondary"
            className="w-10 px-0"
            aria-label={c("gm.previous")}
            title={c("gm.previous")}
            onClick={() => void run({ type: "previous", ...turn })}
          >
            <ChevronUp aria-hidden="true" />
          </Button>
          <Button onClick={() => void run({ type: "next", ...turn })}>
            <ChevronDown aria-hidden="true" />
            {c("gm.next")}
          </Button>
        </div>
      )}

      {!combat && <p className="text-sm">{c("gm.empty")}</p>}

      {scene && prepared > 0 && (
        <div className="flex flex-col gap-1 rounded-xl border border-border p-3">
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5"
              checked={reveal}
              onChange={(e) => setReveal(e.target.checked)}
            />
            {c("gm.reveal")}
          </label>
          <Button
            className="h-auto py-2 whitespace-normal"
            variant={combat ? "secondary" : "default"}
            onClick={() =>
              void run({
                type: "addFromScene",
                sceneId: scene.id,
                characters: !combat,
                reveal,
              })
            }
          >
            {c(combat ? "gm.joinScene" : "gm.fromScene", { count: prepared })}
          </Button>
          {!combat && (
            <p className="text-sm text-muted-foreground">
              {c("gm.fromSceneHelp")}
            </p>
          )}
        </div>
      )}

      {waiting.length > 0 && (
        <div className="flex flex-col gap-2">
          {waiting.some((x) => x.kind === "monster") && (
            <Button
              variant="secondary"
              onClick={() =>
                void run({ type: "rollInitiative", scope: "monsters" })
              }
            >
              {c("gm.rollMonsters")}
            </Button>
          )}
          {waiting.some((x) => x.kind === "character") && (
            <Button
              variant="secondary"
              onClick={() => void run({ type: "rollInitiative", scope: "all" })}
            >
              {c("gm.rollAll")}
            </Button>
          )}
        </div>
      )}
      {combat && !running && (
        <div className="flex flex-col gap-1">
          <Button
            disabled={waiting.length > 0}
            onClick={() => void run({ type: "start" })}
          >
            {c("gm.start")}
          </Button>
          {waiting.length > 0 && (
            <p className="text-sm text-muted-foreground">{c("gm.startHint")}</p>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}

      {combat && (
        <>
          <ol aria-label={c("gm.order")} className="flex flex-col gap-2">
            {combatants.map((one) => (
              <CombatantRow
                key={one.id}
                roomId={roomId}
                combatant={one}
                others={combatants.filter((x) => x.id !== one.id)}
                current={one.id === combat.turnId}
                hiddenRolls={hiddenRolls}
                scene={scene}
                focus={focus?.id === one.id ? focus.n : undefined}
                run={run}
              />
            ))}
          </ol>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5"
              checked={hiddenRolls}
              onChange={(e) => setHiddenRolls(e.target.checked)}
            />
            {c("gm.hiddenRolls")}
          </label>
        </>
      )}

      <AddCombatants
        roomId={roomId}
        present={combatants.flatMap((x) => x.characterId ?? [])}
        open={!combat}
        scene={scene}
        run={run}
      />

      {combat &&
        (ending ? (
          <div
            role="group"
            aria-label={c("gm.end")}
            className="flex flex-col gap-2"
          >
            <p className="text-sm">{c("gm.endConfirm")}</p>
            {combatants.some((x) => x.token) && (
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={removeTokens}
                  onChange={(e) => setRemoveTokens(e.target.checked)}
                />
                {c("gm.removeTokens")}
              </label>
            )}
            <div className="flex gap-2">
              <Button
                className="bg-danger text-background hover:bg-danger/90"
                onClick={() => {
                  setEnding(false);
                  void run({ type: "end", removeTokens });
                }}
              >
                {c("gm.endYes")}
              </Button>
              <Button variant="secondary" onClick={() => setEnding(false)}>
                {c("gm.cancel")}
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="secondary" onClick={() => setEnding(true)}>
            {c("gm.end")}
          </Button>
        ))}
    </div>
  );
}
