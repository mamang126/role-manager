import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLayoutText } from "../../i18n/boardLayout";
import { useMapgenText } from "../../i18n/mapgen";
import { roomQuery } from "../rooms/api";
import type { SceneListItem } from "./boardState";
import { ConnectionStatus } from "./ConnectionStatus";
import type { BoardConnectionStatus } from "./connection";
import { ScreenMenu } from "./ScreenMenu";
import type { ScreenState } from "./layout";
import { SceneMenu } from "./SceneMenu";
import type { ComponentProps, ReactNode } from "react";

/**
 * The board's own bar, instead of the site header: back to the room, the path to the scene
 * (its parent is one press away), the scenes, and what the table is looking at.
 */
export function BoardTopBar({
  roomId,
  status,
  parent,
  onParent,
  scenes,
  screen,
}: {
  roomId: string;
  status: BoardConnectionStatus;
  parent: SceneListItem | undefined;
  onParent(id: string): void;
  scenes: Omit<ComponentProps<typeof SceneMenu>, "roomId">;
  screen: {
    state: ScreenState;
    hasScene: boolean;
    canShow: boolean;
    onShow(): void;
    onClear(): void;
    zone: ReactNode;
    picking: boolean;
    onClose(): void;
  };
}) {
  const l = useLayoutText();
  const text = useMapgenText();
  const roomName = useQuery(roomQuery(roomId)).data?.data?.name;
  return (
    <header
      aria-label={l("bar.label")}
      className="relative z-30 flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-border bg-card px-2 py-1"
    >
      <Link
        to="/rooms/$roomId"
        params={{ roomId }}
        aria-label={l("bar.backToRoom")}
        title={l("bar.backToRoom")}
        className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronLeft aria-hidden="true" className="size-6" />
      </Link>
      <nav
        aria-label={l("bar.path")}
        className="flex min-w-0 flex-1 items-center gap-1 sm:flex-none"
      >
        {parent && (
          <button
            type="button"
            aria-label={text("places.back", { name: parent.name })}
            onClick={() => onParent(parent.id)}
            className="flex min-h-11 min-w-0 max-w-32 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-48"
          >
            <span className="truncate">{parent.name}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
          </button>
        )}
        <div className="flex min-w-0 flex-col leading-tight">
          {roomName && (
            <span className="hidden truncate px-2 text-xs text-muted-foreground sm:block">
              {roomName}
            </span>
          )}
          <SceneMenu roomId={roomId} {...scenes} />
        </div>
      </nav>
      <div className="ml-auto flex items-center gap-2 max-sm:w-full max-sm:justify-between">
        <ConnectionStatus status={status} variant="bar" />
        <ScreenMenu {...screen} />
      </div>
    </header>
  );
}
