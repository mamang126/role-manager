import { Button } from "@role-manager/ui";
import { ChevronDown, Monitor } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLayoutText } from "../../i18n/boardLayout";
import type { ScreenState } from "./layout";
import { Popover } from "./Popover";

interface ScreenMenuProps {
  state: ScreenState;
  /** There is a scene being prepared. */
  hasScene: boolean;
  /** It is loaded, so it can go on the table. */
  canShow: boolean;
  onShow(): void;
  onClear(): void;
  /** The choice of the part of the map the screen shows (`ZonePanel`), if there is a map. */
  zone: ReactNode;
  /** A zone is being drawn on the board: the menu must not close under the pointer. */
  picking: boolean;
  onClose(): void;
}

/**
 * What the table is looking at, always in words («En la tele: esta escena»), with the main
 * action when the scene being prepared is not the one on it, and the rest in a menu.
 */
export function ScreenMenu({
  state,
  hasScene,
  canShow,
  onShow,
  onClear,
  zone,
  picking,
  onClose,
}: ScreenMenuProps) {
  const { t } = useTranslation();
  const l = useLayoutText();
  return (
    <div className="flex items-center gap-2">
      {hasScene && state !== "here" && state !== "unknown" && (
        <Button
          type="button"
          disabled={!canShow}
          onClick={onShow}
          className="h-11"
        >
          <Monitor aria-hidden="true" className="size-4" />
          {l("screen.show")}
        </Button>
      )}
      <Popover
        rootClassName="lg:relative"
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        keepOpenOutside={picking}
        buttonClassName="flex min-h-11 items-center gap-2 rounded-lg bg-secondary px-3 text-sm text-secondary-foreground hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        panelClassName="absolute inset-x-2 top-full z-40 mt-1 flex max-h-[min(75dvh,42rem)] flex-col gap-3 overflow-y-auto rounded-2xl border border-border bg-card p-3 shadow-xl lg:inset-x-auto lg:right-0 lg:w-96"
        button={
          <>
            <Monitor aria-hidden="true" className="size-4 shrink-0" />
            <span>
              {l("screen.label")}:{" "}
              <strong className="font-semibold">{l(`screen.${state}`)}</strong>
            </span>
            <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
          </>
        }
      >
        <h2 className="text-base font-semibold">{l("screen.menuTitle")}</h2>
        <p role="status" className="text-sm">
          {state === "nothing" && t("board.scenes.nothingOnScreen")}
          {state === "here" && t("board.scenes.editingShown")}
          {state === "other" && t("board.scenes.editingHidden")}
        </p>
        {zone ?? <p className="text-sm">{l("screen.notReady")}</p>}
        <Button
          type="button"
          variant="outline"
          disabled={state === "nothing" || state === "unknown"}
          className="h-11"
          onClick={onClear}
        >
          {t("board.scenes.clear")}
        </Button>
      </Popover>
    </div>
  );
}
