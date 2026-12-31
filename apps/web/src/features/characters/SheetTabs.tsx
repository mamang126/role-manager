import { useRef, useState, type ReactNode } from "react";

export interface SheetTab {
  id: string;
  emoji: string;
  label: string;
  content: ReactNode;
}

/**
 * The sheet, one part at a time. Every panel stays mounted, so what is half typed in one is
 * still there after looking at another.
 */
export function SheetTabs({
  label,
  tabs,
}: {
  label: string;
  tabs: SheetTab[];
}) {
  const [chosen, setChosen] = useState(tabs[0]!.id);
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});
  const current = tabs.some((tab) => tab.id === chosen) ? chosen : tabs[0]!.id;

  function onKeyDown(event: React.KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const at = tabs.findIndex((tab) => tab.id === current);
    const next = tabs[(at + step + tabs.length) % tabs.length]!.id;
    setChosen(next);
    buttons.current[next]?.focus();
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        role="tablist"
        aria-label={label}
        className="sticky top-0 z-10 grid auto-cols-fr grid-flow-col gap-1 bg-background py-1"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            ref={(node) => {
              buttons.current[tab.id] = node;
            }}
            type="button"
            role="tab"
            id={`sheet-tab-${tab.id}`}
            aria-controls={`sheet-panel-${tab.id}`}
            aria-selected={current === tab.id}
            tabIndex={current === tab.id ? 0 : -1}
            onClick={() => setChosen(tab.id)}
            onKeyDown={onKeyDown}
            className={`flex min-h-14 min-w-0 flex-col items-center justify-center rounded-md border px-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              current === tab.id
                ? "border-2 border-foreground font-semibold"
                : "border-border"
            }`}
          >
            <span aria-hidden="true" className="text-xl">
              {tab.emoji}
            </span>
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`sheet-panel-${tab.id}`}
          aria-labelledby={`sheet-tab-${tab.id}`}
          hidden={current !== tab.id}
          className={current === tab.id ? "flex flex-col gap-5" : undefined}
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}
