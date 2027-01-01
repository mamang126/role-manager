import { BOARD_MAX_SCENES } from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMapgenText } from "../../i18n/mapgen";
import type { SceneListItem } from "./boardState";
import type { MapRequest } from "./mapPlaces";
import { NewSceneMap } from "./NewSceneMap";
import { moveScene, sceneTree, type SceneNode } from "./sceneTree";
import type { SceneActions } from "./useBoardConnection";

interface SceneListProps {
  roomId: string;
  scenes: SceneListItem[];
  /** The scene being prepared. */
  selectedId: string | null;
  /** The scene on the table. */
  shownId: string | null | undefined;
  /** Whether the selected scene is loaded, so its revision is known. */
  selectedReady: boolean;
  actions: SceneActions;
  /** Opens a map generator. */
  onGenerate(request: MapRequest): void;
}

/**
 * The game master's scenes. Which one is on the table and which one is being prepared is
 * written in words ("En pantalla", "Preparando"), never by colour alone (WCAG 2.2).
 */
export function SceneList({
  roomId,
  scenes,
  selectedId,
  shownId,
  selectedReady,
  actions,
  onGenerate,
}: SceneListProps) {
  const { t } = useTranslation();
  const text = useMapgenText();
  const [name, setName] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const selected = scenes.find((s) => s.id === selectedId);
  const isShown = selected !== undefined && selected.id === shownId;
  const full = scenes.length >= BOARD_MAX_SCENES;

  const newName = () =>
    name.trim() || t("board.scenes.newDefault", { n: scenes.length + 1 });

  const canMove = (step: -1 | 1) =>
    selected !== undefined && moveScene(scenes, selected.id, step) !== null;
  const hasChildren = scenes.some((s) => s.parentId === selectedId);

  /** One scene and, indented under it, the ones that hang from it (D-85). */
  function item({ scene, children }: SceneNode) {
    const onScreen = scene.id === shownId;
    const preparing = scene.id === selectedId;
    return (
      <li key={scene.id} className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={preparing ? "default" : "outline"}
            aria-current={preparing ? "true" : undefined}
            aria-label={t("board.scenes.select", { name: scene.name })}
            onClick={() => actions.select(scene.id)}
          >
            {scene.name}
          </Button>
          {onScreen && (
            <span className="rounded-md border border-border px-2 py-0.5 text-sm font-semibold">
              {t("board.scenes.onScreen")}
            </span>
          )}
          {preparing && (
            <span className="rounded-md border border-dashed border-border px-2 py-0.5 text-sm">
              {t("board.scenes.preparing")}
            </span>
          )}
        </div>
        {children.length > 0 && (
          <ol
            aria-label={text("scenes.inside", { name: scene.name })}
            className="ml-3 flex flex-col gap-1 border-l-2 border-border pl-3"
          >
            {children.map(item)}
          </ol>
        )}
      </li>
    );
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    actions.create(newName());
    setName("");
  }

  return (
    <section
      aria-labelledby="scene-list-title"
      className="flex flex-col gap-3 rounded-md border border-border p-3"
    >
      <h2 id="scene-list-title" className="text-lg font-semibold">
        {t("board.scenes.title")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("board.scenes.help")}</p>

      {scenes.length === 0 ? (
        <p>{t("board.scenes.none")}</p>
      ) : (
        <ol aria-label={t("board.scenes.list")} className="flex flex-col gap-1">
          {sceneTree(scenes).map(item)}
        </ol>
      )}

      <p role="status" className="text-sm">
        {shownId === null && t("board.scenes.nothingOnScreen")}
        {shownId === null && selected ? " " : ""}
        {selected &&
          (isShown
            ? t("board.scenes.editingShown")
            : t("board.scenes.editingHidden"))}
      </p>

      {selected && (
        <div
          role="group"
          aria-label={t("board.scenes.selected", { name: selected.name })}
          className="flex flex-wrap gap-2"
        >
          <Button
            type="button"
            disabled={isShown || !selectedReady}
            onClick={() => actions.show(selected.id)}
          >
            {t("board.scenes.show")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={shownId == null}
            onClick={() => actions.show(null)}
          >
            {t("board.scenes.clear")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!canMove(-1)}
            onClick={() => actions.move(selected.id, -1)}
          >
            {t("board.scenes.moveUp")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!canMove(1)}
            onClick={() => actions.move(selected.id, 1)}
          >
            {t("board.scenes.moveDown")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!selectedReady || full}
            onClick={() =>
              actions.duplicate(
                selected.id,
                t("board.scenes.copyName", { name: selected.name }).slice(
                  0,
                  100,
                ),
              )
            }
          >
            {t("board.scenes.duplicate")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={full}
            onClick={() =>
              onGenerate({
                generator: "pick",
                name: "",
                parent: { sceneId: selected.id },
              })
            }
          >
            {text("scenes.generateInside")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!selectedReady}
            onClick={() => setConfirming(selected.id)}
          >
            {t("board.scenes.remove")}
          </Button>
        </div>
      )}

      {selected && confirming === selected.id && (
        <div
          role="alertdialog"
          aria-label={t("board.scenes.remove")}
          className="flex flex-col gap-2 rounded-md border border-border p-2"
        >
          <p>
            {t("board.scenes.confirmRemove", { name: selected.name })}
            {isShown ? t("board.scenes.confirmRemoveShown") : ""}
            {hasChildren ? ` ${text("scenes.childrenStay")}` : ""}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              onClick={() => {
                actions.remove(selected.id);
                setConfirming(null);
              }}
            >
              {t("board.scenes.confirmYes")}
            </Button>
            <Button
              type="button"
              variant="outline"
              autoFocus
              onClick={() => setConfirming(null)}
            >
              {t("board.scenes.confirmNo")}
            </Button>
          </div>
        </div>
      )}

      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t("board.scenes.newLabel")}
          <input
            type="text"
            value={name}
            maxLength={100}
            onChange={(event) => setName(event.target.value)}
            className="h-9 rounded-md border border-border bg-background px-2"
          />
        </label>
        <Button type="submit" disabled={full}>
          {t("board.scenes.create")}
        </Button>
        {full && <span role="status">{t("board.scenes.limit")}</span>}
      </form>
      <NewSceneMap
        roomId={roomId}
        name={newName}
        disabled={full}
        create={actions.create}
        onGenerate={() =>
          onGenerate({
            generator: "pick",
            name: name.trim(),
            onCreated: () => setName(""),
          })
        }
        onCreated={() => setName("")}
      />
    </section>
  );
}
