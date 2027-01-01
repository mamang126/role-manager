import { BOARD_MAX_SCENES } from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import {
  ArrowDown,
  ArrowUp,
  Castle,
  ChevronDown,
  Copy,
  Ellipsis,
  Image as ImageIcon,
  Landmark,
  Map as MapIcon,
  Plus,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { inputClass } from "../../components/Field";
import { useLayoutText } from "../../i18n/boardLayout";
import { useMapgenText } from "../../i18n/mapgen";
import type { SceneListItem } from "./boardState";
import { sceneKind, type SceneKind } from "./layout";
import type { MapRequest } from "./mapPlaces";
import { NewSceneMap } from "./NewSceneMap";
import { Popover } from "./Popover";
import { moveScene, sceneTree, type SceneNode } from "./sceneTree";
import { assetUrl, useAssetImage } from "./useAssetImage";
import type { SceneActions } from "./useBoardConnection";

const ICONS: Record<SceneKind, LucideIcon> = {
  dungeon: Castle,
  realm: MapIcon,
  place: Landmark,
  map: ImageIcon,
};

/**
 * The picture of a scene. Only the scene that is loaded has its map at hand (the server
 * serves an image only from the scene on the table or the one being prepared), so every
 * other one shows an icon for its kind.
 */
function Thumb({
  kind,
  assetId,
}: {
  kind: SceneKind;
  assetId: string | null | undefined;
}) {
  const loaded = useAssetImage(assetId);
  const Icon = ICONS[kind];
  return (
    <span
      aria-hidden="true"
      className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-secondary text-secondary-foreground"
    >
      {assetId && loaded ? (
        <img
          src={assetUrl(assetId)}
          alt=""
          className="size-full object-cover"
        />
      ) : (
        <Icon className="size-5" />
      )}
    </span>
  );
}

interface SceneMenuProps {
  roomId: string;
  scenes: SceneListItem[];
  /** The scene being prepared. */
  selectedId: string | null;
  /** The scene on the table. */
  shownId: string | null | undefined;
  /** Whether the selected scene is loaded, so its revision is known. */
  selectedReady: boolean;
  /** What is known of the scene that is loaded, for its picture. */
  held: {
    sceneId: string;
    isDungeon: boolean;
    hasPlaces: boolean;
    mapAssetId: string | null;
  } | null;
  actions: SceneActions;
  /** Opens a map generator. */
  onGenerate(request: MapRequest): void;
  open: boolean;
  onOpenChange(open: boolean): void;
}

/**
 * The scenes of the room as a tree (D-85), with what is done to each one. Which one is on
 * the table and which one is being prepared is written in words, never by colour alone.
 */
export function SceneMenu({
  roomId,
  scenes,
  selectedId,
  shownId,
  selectedReady,
  held,
  actions,
  onGenerate,
  open,
  onOpenChange,
}: SceneMenuProps) {
  const { t } = useTranslation();
  const text = useMapgenText();
  const l = useLayoutText();
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const selected = scenes.find((s) => s.id === selectedId);
  const full = scenes.length >= BOARD_MAX_SCENES;
  // With no scene at all the only thing to do is to make one.
  const showForm = creating || scenes.length === 0;

  const newName = () =>
    name.trim() || t("board.scenes.newDefault", { n: scenes.length + 1 });
  const close = () => onOpenChange(false);

  function row({ scene, children }: SceneNode) {
    const onTv = scene.id === shownId;
    const preparing = scene.id === selectedId;
    const ready = preparing && selectedReady;
    const expanded = opened === scene.id;
    const isShown = scene.id === shownId;
    const hasChildren = children.length > 0;
    const canMove = (step: -1 | 1) =>
      moveScene(scenes, scene.id, step) !== null;
    return (
      <li key={scene.id} className="flex flex-col gap-1">
        <div
          className={`flex items-center gap-1 rounded-xl pr-1 ${
            preparing ? "bg-secondary" : ""
          }`}
        >
          <button
            type="button"
            aria-current={preparing ? "true" : undefined}
            aria-label={t("board.scenes.select", { name: scene.name })}
            onClick={() => {
              actions.select(scene.id);
              close();
            }}
            className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-xl p-1 text-left hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Thumb
              kind={sceneKind(scene, held ?? undefined)}
              assetId={held?.sceneId === scene.id ? held.mapAssetId : null}
            />
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-semibold">
                {scene.name}
              </span>
              {(onTv || preparing) && (
                <span className="text-xs text-muted-foreground">
                  {[
                    onTv && l("scenes.onTv"),
                    preparing && t("board.scenes.preparing"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              )}
            </span>
          </button>
          <button
            type="button"
            aria-label={l("scenes.more", { name: scene.name })}
            aria-expanded={expanded}
            onClick={() => setOpened(expanded ? null : scene.id)}
            className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Ellipsis aria-hidden="true" className="size-5" />
          </button>
        </div>
        {expanded && (
          <div
            role="group"
            aria-label={l("scenes.actions", { name: scene.name })}
            className="ml-2 flex flex-col gap-2 rounded-xl border border-border p-2"
          >
            {!ready && (
              <p className="text-xs text-muted-foreground">
                {l("scenes.selectFirst")}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                disabled={isShown || !ready}
                aria-label={l("scenes.showNamed", { name: scene.name })}
                onClick={() => {
                  actions.show(scene.id);
                  close();
                }}
              >
                {l("screen.show")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!canMove(-1)}
                aria-label={l("scenes.moveUpNamed", { name: scene.name })}
                onClick={() => actions.move(scene.id, -1)}
              >
                <ArrowUp aria-hidden="true" className="size-4" />
                {t("board.scenes.moveUp")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!canMove(1)}
                aria-label={l("scenes.moveDownNamed", { name: scene.name })}
                onClick={() => actions.move(scene.id, 1)}
              >
                <ArrowDown aria-hidden="true" className="size-4" />
                {t("board.scenes.moveDown")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!ready || full}
                aria-label={l("scenes.duplicateNamed", { name: scene.name })}
                onClick={() =>
                  actions.duplicate(
                    scene.id,
                    t("board.scenes.copyName", { name: scene.name }).slice(
                      0,
                      100,
                    ),
                  )
                }
              >
                <Copy aria-hidden="true" className="size-4" />
                {t("board.scenes.duplicate")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!ready}
                aria-label={l("scenes.removeNamed", { name: scene.name })}
                onClick={() => setConfirming(scene.id)}
              >
                <Trash2 aria-hidden="true" className="size-4" />
                {t("board.scenes.remove")}
              </Button>
            </div>
            {confirming === scene.id && (
              <div
                role="alertdialog"
                aria-label={t("board.scenes.remove")}
                className="flex flex-col gap-2 rounded-lg border border-border p-2"
              >
                <p className="text-sm">
                  {t("board.scenes.confirmRemove", { name: scene.name })}
                  {isShown ? t("board.scenes.confirmRemoveShown") : ""}
                  {hasChildren ? ` ${text("scenes.childrenStay")}` : ""}
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      actions.remove(scene.id);
                      setConfirming(null);
                      setOpened(null);
                    }}
                  >
                    {t("board.scenes.confirmYes")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    autoFocus
                    onClick={() => setConfirming(null)}
                  >
                    {t("board.scenes.confirmNo")}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
        {hasChildren && (
          <ol
            aria-label={text("scenes.inside", { name: scene.name })}
            className="ml-5 flex flex-col gap-1 border-l-2 border-border pl-2"
          >
            {children.map(row)}
          </ol>
        )}
      </li>
    );
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    actions.create(newName());
    setName("");
    close();
  }

  return (
    <Popover
      open={open}
      onOpenChange={onOpenChange}
      rootClassName="lg:relative"
      label={l("bar.sceneMenu", { name: selected?.name ?? l("bar.noScene") })}
      buttonClassName="flex min-h-11 min-w-0 max-w-full items-center gap-1 rounded-lg px-2 text-left hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      panelClassName="absolute inset-x-2 top-full z-40 mt-1 flex max-h-[min(75dvh,42rem)] flex-col gap-3 overflow-y-auto rounded-2xl border border-border bg-card p-3 shadow-xl lg:inset-x-auto lg:left-0 lg:w-[26rem]"
      button={
        <>
          <span className="truncate text-base font-bold">
            {selected?.name ?? l("bar.noScene")}
          </span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
        </>
      }
    >
      <div>
        <h2 className="text-base font-semibold">{t("board.scenes.title")}</h2>
        <p className="text-sm text-muted-foreground">
          {t("board.scenes.help")}
        </p>
      </div>

      {scenes.length === 0 ? (
        <p className="text-sm">{t("board.scenes.none")}</p>
      ) : (
        <ol aria-label={t("board.scenes.list")} className="flex flex-col gap-1">
          {sceneTree(scenes).map(row)}
        </ol>
      )}

      {selected && (
        <Button
          type="button"
          variant="outline"
          disabled={full}
          className="h-11 w-full"
          onClick={() => {
            close();
            onGenerate({
              generator: "pick",
              name: "",
              parent: { sceneId: selected.id },
            });
          }}
        >
          <MapIcon aria-hidden="true" className="size-4" />
          {text("scenes.generateInside")}
        </Button>
      )}

      <div className="flex flex-col gap-2">
        {scenes.length > 0 && (
          <button
            type="button"
            aria-expanded={showForm}
            onClick={() => setCreating(!creating)}
            className="flex min-h-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus aria-hidden="true" className="size-4" />
            {l("scenes.newScene")}
          </button>
        )}
        <div hidden={!showForm} className="flex flex-col gap-3">
          <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-medium">
              {t("board.scenes.newLabel")}
              <input
                type="text"
                value={name}
                maxLength={100}
                onChange={(event) => setName(event.target.value)}
                className={inputClass}
              />
            </label>
            <Button type="submit" disabled={full} className="h-11">
              {t("board.scenes.create")}
            </Button>
          </form>
          {full && <p role="status">{t("board.scenes.limit")}</p>}
          <NewSceneMap
            roomId={roomId}
            name={newName}
            disabled={full}
            create={actions.create}
            onGenerate={() => {
              close();
              onGenerate({
                generator: "pick",
                name: name.trim(),
                onCreated: () => setName(""),
              });
            }}
            onCreated={() => {
              setName("");
              close();
            }}
          />
        </div>
      </div>
    </Popover>
  );
}
