import { useRef, useState, type ReactNode } from "react";

export interface SheetTab {
  id: string;
  icon: ReactNode;
  label: string;
  content: ReactNode;
}

/**
 * The sheet, one part at a time. Every panel stays mounted, so what is half typed in one is
 * still there after looking at another. On a phone the tabs are a bar fixed to the bottom of
 * the screen (`bar`); on a wide one they are a strip above the panel (`strip`).
 */
export function SheetTabs({
  label,
  tabs,
  variant,
  chosen: controlled,
  onChoose,
}: {
  label: string;
  tabs: SheetTab[];
  variant: "bar" | "strip";
  chosen?: string;
  onChoose?: (id: string) => void;
}) {
  const [own, setOwn] = useState(tabs[0]!.id);
  const chosen = controlled ?? own;
  const choose = (id: string) => {
    setOwn(id);
    onChoose?.(id);
  };
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});
  const current = tabs.some((tab) => tab.id === chosen) ? chosen : tabs[0]!.id;

  function onKeyDown(event: React.KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const at = tabs.findIndex((tab) => tab.id === current);
    const next = tabs[(at + step + tabs.length) % tabs.length]!.id;
    choose(next);
    buttons.current[next]?.focus();
  }

  const bar = variant === "bar";
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div
        role="tablist"
        aria-label={label}
        className={
          bar
            ? "fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t border-border bg-card pb-[env(safe-area-inset-bottom)]"
            : "flex gap-1 border-b border-border"
        }
      >
        {tabs.map((tab) => {
          const active = current === tab.id;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                buttons.current[tab.id] = node;
              }}
              type="button"
              role="tab"
              id={`sheet-tab-${tab.id}`}
              aria-controls={`sheet-panel-${tab.id}`}
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onClick={() => choose(tab.id)}
              onKeyDown={onKeyDown}
              className={
                bar
                  ? `flex min-h-14 min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 border-t-2 px-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
                      active
                        ? "border-primary font-bold text-primary"
                        : "border-transparent text-muted-foreground"
                    }`
                  : `-mb-px min-h-11 cursor-pointer border-b-2 px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      active
                        ? "border-primary font-bold text-primary"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    }`
              }
            >
              {bar && (
                <span aria-hidden="true" className="[&>svg]:size-5">
                  {tab.icon}
                </span>
              )}
              {tab.label}
            </button>
          );
        })}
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
