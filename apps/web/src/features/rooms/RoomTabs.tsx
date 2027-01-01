import { useNavigate } from "@tanstack/react-router";
import { useRef } from "react";
import { useRoomText } from "../../i18n/room";

export type RoomTab = "jugar" | "preparar";
const TABS: RoomTab[] = ["jugar", "preparar"];

export const tabId = (tab: RoomTab) => `room-tab-${tab}`;
export const panelId = (tab: RoomTab) => `room-panel-${tab}`;

/**
 * The two tabs of the game master. The tab is in the address (`?tab=preparar`), so it
 * survives a reload and the back button, and it answers the arrow keys, Home and End.
 */
export function RoomTabs({
  roomId,
  current,
}: {
  roomId: string;
  current: RoomTab;
}) {
  const r = useRoomText();
  const navigate = useNavigate();
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  function choose(tab: RoomTab, focus = false) {
    void navigate({
      to: "/rooms/$roomId",
      params: { roomId },
      search: tab === "preparar" ? { tab } : {},
    });
    if (focus) refs.current[tab]?.focus();
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const at = TABS.indexOf(current);
    const next =
      event.key === "ArrowRight"
        ? TABS[(at + 1) % TABS.length]
        : event.key === "ArrowLeft"
          ? TABS[(at + TABS.length - 1) % TABS.length]
          : event.key === "Home"
            ? TABS[0]
            : event.key === "End"
              ? TABS[TABS.length - 1]
              : undefined;
    if (!next) return;
    event.preventDefault();
    choose(next, true);
  }

  return (
    <div
      role="tablist"
      aria-label={r("tabsLabel")}
      onKeyDown={onKeyDown}
      className="flex gap-6 border-b border-border"
    >
      {TABS.map((tab) => {
        const selected = tab === current;
        return (
          <button
            key={tab}
            ref={(el) => {
              refs.current[tab] = el;
            }}
            id={tabId(tab)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panelId(tab)}
            tabIndex={selected ? 0 : -1}
            onClick={() => choose(tab)}
            className={`-mb-px min-h-11 cursor-pointer border-b-2 px-1 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              selected
                ? "border-primary font-semibold text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {r(tab === "jugar" ? "play" : "prepare")}
          </button>
        );
      })}
    </div>
  );
}
