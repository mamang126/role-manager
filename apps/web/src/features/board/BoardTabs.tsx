import { useRef, type ReactNode } from "react";
import { useTokenText } from "../../i18n/tokens";

const TABS = [
  "scenes",
  "map",
  "dungeon",
  "places",
  "tokens",
  "drawing",
  "rolls",
  "characters",
] as const;
export type BoardTab = (typeof TABS)[number];
/** These open their own live connection: not before they are looked at. */
const ON_FIRST_VISIT: ReadonlySet<BoardTab> = new Set(["rolls", "characters"]);

/**
 * The game master's controls, one section at a time. A panel stays mounted once shown, so
 * what is half typed in one is still there after looking at another.
 */
export function BoardTabs({
  tab,
  onTab,
  panels,
  dungeon,
  places,
}: {
  tab: BoardTab;
  onTab(tab: BoardTab): void;
  panels: Record<BoardTab, ReactNode>;
  /** The scene is a generated dungeon: it has a section of its own. */
  dungeon: boolean;
  /** The scene has places marked on its map: they have one too. */
  places: boolean;
}) {
  const tk = useTokenText();
  const buttons = useRef<Partial<Record<BoardTab, HTMLButtonElement>>>({});
  const visited = useRef(new Set<BoardTab>());
  visited.current.add(tab);
  const shown = TABS.filter(
    (id) => (id !== "dungeon" || dungeon) && (id !== "places" || places),
  );

  function onKeyDown(event: React.KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next =
      shown[(shown.indexOf(tab) + step + shown.length) % shown.length]!;
    onTab(next);
    buttons.current[next]?.focus();
  }

  return (
    <div className="flex min-h-0 flex-col gap-2 md:order-first md:w-80 md:shrink-0 lg:w-96">
      <div
        role="tablist"
        aria-label={tk("tabs.label")}
        className="grid grid-cols-3 gap-1"
      >
        {shown.map((id) => (
          <button
            key={id}
            ref={(node) => {
              buttons.current[id] = node ?? undefined;
            }}
            type="button"
            role="tab"
            id={`board-tab-${id}`}
            aria-controls={`board-panel-${id}`}
            aria-selected={tab === id}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => onTab(id)}
            onKeyDown={onKeyDown}
            className={`h-11 rounded-md border text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              tab === id
                ? "border-2 border-foreground font-semibold"
                : "border-border"
            }`}
          >
            {tk(`tabs.${id}`)}
          </button>
        ))}
      </div>
      {shown.map((id) => (
        <div
          key={id}
          role="tabpanel"
          id={`board-panel-${id}`}
          aria-labelledby={`board-tab-${id}`}
          hidden={tab !== id}
          className={
            tab === id
              ? "flex min-h-0 flex-col gap-3 md:flex-1 md:overflow-y-auto [&>*]:shrink-0"
              : undefined
          }
        >
          {ON_FIRST_VISIT.has(id) && !visited.current.has(id)
            ? null
            : panels[id]}
        </div>
      ))}
    </div>
  );
}
