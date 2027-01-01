import { BOARD_MAX_SCENES } from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { Map as MapIcon } from "lucide-react";
import { useLayoutText } from "../../i18n/boardLayout";
import type { SceneListItem } from "./boardState";
import { childrenOf } from "./layout";
import type { MapRequest } from "./mapPlaces";

/** The maps that hang from the scene being prepared, to go into or to add another (D-85). */
export function ChildMaps({
  scene,
  scenes,
  onOpen,
  onGenerate,
}: {
  scene: SceneListItem;
  scenes: SceneListItem[];
  onOpen(sceneId: string): void;
  onGenerate(request: MapRequest): void;
}) {
  const l = useLayoutText();
  const inside = childrenOf(scenes, scene.id);
  return (
    <section aria-labelledby="child-maps-title" className="flex flex-col gap-2">
      <h3 id="child-maps-title" className="text-base font-semibold">
        {l("side.inside")}
      </h3>
      {inside.length === 0 ? (
        <p className="text-sm text-muted-foreground">{l("side.insideNone")}</p>
      ) : (
        <ul
          aria-label={l("side.insideList", { name: scene.name })}
          className="flex flex-col gap-1"
        >
          {inside.map((child) => (
            <li key={child.id}>
              <button
                type="button"
                aria-label={l("side.enter", { name: child.name })}
                onClick={() => onOpen(child.id)}
                className="flex min-h-11 w-full items-center gap-2 rounded-lg bg-secondary px-3 text-left text-sm font-semibold text-secondary-foreground hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MapIcon aria-hidden="true" className="size-4 shrink-0" />
                {child.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      <Button
        type="button"
        variant="outline"
        className="h-11"
        disabled={scenes.length >= BOARD_MAX_SCENES}
        onClick={() =>
          onGenerate({
            generator: "pick",
            name: "",
            parent: { sceneId: scene.id },
          })
        }
      >
        {l("side.generate")}
      </Button>
    </section>
  );
}
