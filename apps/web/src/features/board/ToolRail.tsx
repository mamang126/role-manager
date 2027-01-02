import {
  CircleUser,
  Eye,
  MapPin,
  MousePointer2,
  PanelRight,
  Pencil,
  type LucideIcon,
} from "lucide-react";
import { useLayoutText } from "../../i18n/boardLayout";
import { AVOID_ATTRIBUTE } from "./AnchoredCard";
import type { ToolId } from "./layout";

const ICONS: Record<ToolId, LucideIcon> = {
  move: MousePointer2,
  tokens: CircleUser,
  draw: Pencil,
  fog: Eye,
  places: MapPin,
};

const itemClass = (active: boolean) =>
  `flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:size-[4.25rem] lg:flex-none ${
    active
      ? "bg-primary text-primary-foreground"
      : "text-muted-foreground hover:bg-secondary hover:text-foreground"
  }`;

/**
 * The tools of the board, with icon and word: a bar under the map on a narrow screen, a column
 * beside it from a tablet held flat up. The fourth is the map's own (fog or places).
 */
export function ToolRail({
  tool,
  onTool,
  own,
  panelOpen,
  onPanel,
}: {
  /** The one marked, if it is not the panel. */
  tool: ToolId | null;
  onTool(tool: ToolId): void;
  own: "fog" | "places" | null;
  panelOpen: boolean;
  /** Only shown on a narrow screen, where the panel is a sheet. */
  onPanel(): void;
}) {
  const l = useLayoutText();
  const tools: ToolId[] = ["move", "tokens", "draw", ...(own ? [own] : [])];
  return (
    <div
      role="group"
      aria-label={l("tools.label")}
      {...{ [AVOID_ATTRIBUTE]: "" }}
      className="order-last flex h-[4.5rem] shrink-0 items-stretch justify-around gap-1 border-t border-border bg-card p-1 lg:absolute lg:left-3 lg:top-1/2 lg:z-10 lg:h-auto lg:-translate-y-1/2 lg:flex-col lg:justify-start lg:rounded-2xl lg:border lg:shadow-lg"
    >
      {tools.map((id) => {
        const Icon = ICONS[id];
        return (
          <button
            key={id}
            type="button"
            aria-pressed={tool === id}
            onClick={() => onTool(id)}
            className={itemClass(tool === id)}
          >
            <Icon aria-hidden="true" className="size-5" />
            {l(`tools.${id}`)}
          </button>
        );
      })}
      <button
        type="button"
        aria-pressed={panelOpen}
        onClick={onPanel}
        className={`${itemClass(panelOpen)} lg:hidden`}
      >
        <PanelRight aria-hidden="true" className="size-5" />
        {l("tools.panel")}
      </button>
    </div>
  );
}
