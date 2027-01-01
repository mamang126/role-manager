import type { DungeonChange } from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { Eye, EyeOff } from "lucide-react";
import { useLayoutText } from "../../i18n/boardLayout";
import { useMapgenText } from "../../i18n/mapgen";

/**
 * The fog of a dungeon (D-84): uncover or cover everything at once, and how the rest is
 * done (on the map, or from the list of rooms in the panel).
 */
export function FogTray({
  onChange,
}: {
  onChange(change: DungeonChange): void;
}) {
  const text = useMapgenText();
  const l = useLayoutText();
  return (
    <section aria-labelledby="fog-tray-title" className="flex flex-col gap-3">
      <h2 id="fog-tray-title" className="text-base font-semibold">
        {l("tools.fog")}
      </h2>
      <p className="text-sm text-muted-foreground">{text("panel.help")}</p>
      <p className="text-sm text-muted-foreground">{text("dungeon.legend")}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={() => onChange({ kind: "all", revealed: true })}
        >
          <Eye aria-hidden="true" className="size-4" />
          {text("panel.all")}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={() => {
            if (window.confirm(text("panel.noneConfirm")))
              onChange({ kind: "all", revealed: false });
          }}
        >
          <EyeOff aria-hidden="true" className="size-4" />
          {text("panel.none")}
        </Button>
      </div>
    </section>
  );
}
