import { ChevronRight } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { useLayoutText } from "../../i18n/boardLayout";
import { useCombatText } from "../../i18n/combat";
import { RoomCharacters } from "../characters/RoomCharacters";
import {
  CombatPanel,
  type CombatFocus,
  type CombatScene,
} from "../combat/CombatPanel";
import { RollHistory } from "../dice/RollHistory";
import { AVOID_ATTRIBUTE } from "./AnchoredCard";
import type { ContextTab } from "./layout";

export type SideTab = "context" | "table" | "combat";

/**
 * The panel on the right of the map: «Mesa» (the characters of the room and the dice),
 * «Combate», and a tab that depends on the scene (its dungeon, its places or its map). Beside
 * the map from a tablet held flat up, a sheet over it on a narrower screen. «Mesa» and
 * «Combate» open their own connections, so they are not mounted until they are looked at;
 * they stay mounted after that.
 */
export function SidePanel({
  roomId,
  open,
  onClose,
  tab,
  onTab,
  context,
  combatScene,
  combatFocus,
  children,
}: {
  roomId: string;
  open: boolean;
  onClose(): void;
  tab: SideTab;
  onTab(tab: SideTab): void;
  /** What the second tab is called. */
  context: ContextTab;
  /** The map being prepared, where the enemies of a combat can be put. */
  combatScene: CombatScene | undefined;
  /** The row of the combat to open. */
  combatFocus: CombatFocus | undefined;
  /** The content of the second tab. */
  children: ReactNode;
}) {
  const l = useLayoutText();
  const c = useCombatText();
  const buttons = useRef<Partial<Record<SideTab, HTMLButtonElement>>>({});
  const seen = useRef(new Set<SideTab>());
  seen.current.add(tab);
  const tabs: SideTab[] = ["table", "combat", "context"];
  const name = (id: SideTab) =>
    id === "table"
      ? l("side.table")
      : id === "combat"
        ? c("tab")
        : l(`side.${context}`);

  function onKeyDown(event: React.KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length]!;
    onTab(next);
    buttons.current[next]?.focus();
  }

  return (
    <aside
      aria-label={l("side.label")}
      hidden={!open}
      {...{ [AVOID_ATTRIBUTE]: "" }}
      className="absolute inset-x-0 bottom-[4.5rem] z-20 flex max-h-[65%] flex-col overflow-hidden rounded-t-2xl border-t border-border bg-card shadow-2xl lg:static lg:max-h-none lg:w-80 lg:shrink-0 lg:rounded-none lg:border-l lg:border-t-0 lg:shadow-none xl:w-96"
    >
      <div className="flex items-center border-b border-border px-2">
        <div
          role="tablist"
          aria-label={l("side.tabs")}
          className="flex flex-1 gap-1"
        >
          {tabs.map((id) => (
            <button
              key={id}
              ref={(node) => {
                buttons.current[id] = node ?? undefined;
              }}
              type="button"
              role="tab"
              id={`board-side-tab-${id}`}
              aria-controls={`board-side-panel-${id}`}
              aria-selected={tab === id}
              tabIndex={tab === id ? 0 : -1}
              onClick={() => onTab(id)}
              onKeyDown={onKeyDown}
              className={`min-h-12 border-b-2 px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                tab === id
                  ? "border-primary font-bold"
                  : "border-transparent font-medium text-muted-foreground hover:text-foreground"
              }`}
            >
              {name(id)}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label={l("side.close")}
          title={l("side.close")}
          onClick={onClose}
          className="grid size-11 place-items-center rounded-lg hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronRight
            aria-hidden="true"
            className="size-5 max-lg:rotate-90"
          />
        </button>
      </div>
      {tabs.map((id) => (
        <div
          key={id}
          role="tabpanel"
          id={`board-side-panel-${id}`}
          aria-labelledby={`board-side-tab-${id}`}
          hidden={tab !== id}
          className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3 [&>*]:shrink-0"
        >
          {id === "context" ? (
            children
          ) : !seen.current.has(id) ? null : id === "combat" ? (
            <CombatPanel
              roomId={roomId}
              scene={combatScene}
              focus={combatFocus}
            />
          ) : (
            <>
              <RoomCharacters roomId={roomId} newTab />
              <RollHistory roomId={roomId} isGm />
            </>
          )}
        </div>
      ))}
    </aside>
  );
}
