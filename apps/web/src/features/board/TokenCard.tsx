import { Button } from "@role-manager/ui";
import { Ellipsis, Eye, EyeOff, Minus, Plus, Trash2, X } from "lucide-react";
import { useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { GmCombatant } from "@role-manager/protocol";
import { useCombatText } from "../../i18n/combat";
import { useTokenText } from "../../i18n/tokens";
import { TokenCombat, TokenJoin } from "../combat/TokenCombat";
import type { BoardToken } from "./boardState";
import type { BoardViewControls } from "./BoardCanvas";
import { AnchoredCard } from "./AnchoredCard";
import { ColorChoice } from "./ColorChoice";
import {
  TOKEN_COLORS,
  TOKEN_MAX_CELLS,
  TOKEN_MIN_CELLS,
  cellsLabel,
  clampCells,
  stepCells,
} from "./tokenGeometry";
import type { TokenActions } from "./useBoardConnection";
import { MAP_ACCEPT, uploadImage, type UploadErrorKey } from "./uploadMap";

export const TOKEN_CARD_ID = "token-card";

const round =
  "grid size-11 place-items-center rounded-lg border border-border hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40";

interface CardProps {
  roomId: string;
  token: BoardToken;
  gridSize: number;
  actions: TokenActions;
  controls: RefObject<BoardViewControls | null>;
  /** While the token is being dragged the card gets out of the way. */
  hidden: boolean;
  /** Who it is in the combat, if it is fighting. */
  combatant: GmCombatant | undefined;
  /** For a creature that is in no fight: where it is, and whether it would start one. */
  prepared: { sceneId: string; starts: boolean } | undefined;
  onOpenCombat(combatantId: string): void;
  /** Closes the card (the token stays chosen). */
  onClose(): void;
  /** Nothing is chosen any more (the token is gone, or the game master let go of it). */
  onDeselect(): void;
}

/**
 * The card of a token (R-4), next to it on the map: hide or show, size, colour and delete
 * at one touch, and the rest (name, exact size, portrait) behind «Más». Each change is one
 * action, saved at once, like in the tray it replaces.
 */
export function TokenCard({
  roomId,
  token,
  gridSize,
  actions,
  controls,
  hidden: away,
  combatant,
  prepared,
  onOpenCombat,
  onClose,
  onDeselect,
}: CardProps) {
  const tk = useTokenText();
  const [more, setMore] = useState(false);
  const [colors, setColors] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const hidden = token.hidden === true;
  const cells = token.width / gridSize;
  const colorName =
    TOKEN_COLORS.find((c) => c.value === token.color)?.id ?? "blue";

  function resize(next: number) {
    if (Math.abs(next - cells) < 1e-6) return;
    const units = next * gridSize;
    actions.update(token.id, { width: units, height: units });
  }

  function onEscape() {
    // One thing at a time: the colours, then the rest of the card.
    if (confirming) setConfirming(false);
    else if (colors) setColors(false);
    else onClose();
  }

  return (
    <AnchoredCard
      id={TOKEN_CARD_ID}
      label={tk("card.label", { name: token.name })}
      anchor={{
        x: token.x,
        y: token.y,
        width: token.width,
        height: token.height,
      }}
      controls={controls}
      order={["above", "below", "right", "left"]}
      hidden={away}
      onEscape={onEscape}
      testId="token-card"
    >
      <div className="flex items-center gap-1 pl-1">
        <h3 className="min-w-0 flex-1 truncate text-base font-semibold">
          {token.name}
        </h3>
        {hidden && (
          <span
            role="status"
            className="flex items-center gap-1 text-xs font-medium text-muted-foreground"
          >
            <EyeOff aria-hidden="true" className="size-4" />
            {tk("card.hiddenShort")}
          </span>
        )}
        <button
          type="button"
          aria-expanded={more}
          aria-label={more ? tk("card.less") : tk("card.more")}
          title={more ? tk("card.less") : tk("card.more")}
          onClick={() => setMore(!more)}
          className="grid size-11 place-items-center rounded-lg hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Ellipsis aria-hidden="true" className="size-5" />
        </button>
        <button
          type="button"
          aria-label={tk("card.close")}
          title={tk("card.close")}
          onClick={onClose}
          className="grid size-11 place-items-center rounded-lg hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>

      {confirming ? (
        <div
          role="alertdialog"
          aria-label={tk("remove")}
          className="flex flex-col gap-2 p-1"
        >
          <p className="font-medium">
            {tk("confirmRemove", { name: token.name })}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="h-11"
              onClick={() => {
                setConfirming(false);
                actions.remove(token.id);
                onDeselect();
              }}
            >
              {tk("confirmYes")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => setConfirming(false)}
            >
              {tk("confirmNo")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            aria-label={hidden ? tk("show") : tk("hide")}
            onClick={() => actions.update(token.id, { hidden: !hidden })}
            className="flex min-h-11 items-center gap-1.5 rounded-lg bg-secondary px-2.5 font-semibold text-secondary-foreground hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {hidden ? (
              <Eye aria-hidden="true" className="size-4" />
            ) : (
              <EyeOff aria-hidden="true" className="size-4" />
            )}
            {hidden ? tk("card.showShort") : tk("card.hideShort")}
          </button>
          <div
            role="group"
            aria-label={tk("card.sizeGroup")}
            className="flex items-center"
          >
            <button
              type="button"
              aria-label={tk("card.smaller")}
              title={tk("card.smaller")}
              disabled={cells <= TOKEN_MIN_CELLS}
              onClick={() => resize(stepCells(cells, -1))}
              className={round}
            >
              <Minus aria-hidden="true" className="size-4" />
            </button>
            <span
              className="min-w-10 text-center font-semibold tabular-nums"
              aria-label={tk("card.sizeNow", { size: cellsLabel(cells) })}
              role="status"
            >
              {cellsLabel(cells)}
            </span>
            <button
              type="button"
              aria-label={tk("card.bigger")}
              title={tk("card.bigger")}
              disabled={cells >= TOKEN_MAX_CELLS}
              onClick={() => resize(stepCells(cells, 1))}
              className={round}
            >
              <Plus aria-hidden="true" className="size-4" />
            </button>
          </div>
          <button
            type="button"
            aria-expanded={colors}
            aria-label={tk("card.color", { color: tk(`colors.${colorName}`) })}
            title={tk("card.color", { color: tk(`colors.${colorName}`) })}
            onClick={() => setColors(!colors)}
            className={round}
          >
            <span
              aria-hidden="true"
              className="size-6 rounded-full border border-black/30"
              style={{ backgroundColor: token.color }}
            />
          </button>
          <button
            type="button"
            aria-label={tk("remove")}
            title={tk("remove")}
            onClick={() => setConfirming(true)}
            className={round}
          >
            <Trash2 aria-hidden="true" className="size-4" />
          </button>
        </div>
      )}

      {colors && !confirming && (
        <ColorChoice
          label={tk("color")}
          value={token.color}
          onChange={(color) => {
            if (color !== token.color) actions.update(token.id, { color });
          }}
        />
      )}

      {combatant && !confirming && (
        <TokenCombat
          roomId={roomId}
          combatant={combatant}
          onOpen={() => onOpenCombat(combatant.id)}
        />
      )}

      {prepared && !confirming && (
        <TokenJoin
          key={token.id}
          roomId={roomId}
          tokenId={token.id}
          {...prepared}
        />
      )}

      {more && !confirming && (
        <TokenMore
          // The fields start again when the token changes from outside.
          key={`${token.id}|${token.name}|${token.width}`}
          roomId={roomId}
          token={token}
          gridSize={gridSize}
          actions={actions}
          namedByCombat={combatant?.kind === "monster"}
          onDeselect={onDeselect}
        />
      )}
    </AnchoredCard>
  );
}

/** What is not worth a button on the card: the name, the exact size and the portrait. */
function TokenMore({
  roomId,
  token,
  gridSize,
  actions,
  namedByCombat,
  onDeselect,
}: {
  roomId: string;
  token: BoardToken;
  gridSize: number;
  actions: TokenActions;
  /** A creature of the combat goes by the name it has there. */
  namedByCombat: boolean;
  onDeselect(): void;
}) {
  const ct = useCombatText();
  const tk = useTokenText();
  const { t } = useTranslation();
  const cells = token.width / gridSize;
  const [name, setName] = useState(token.name);
  const [size, setSize] = useState(String(Math.round(cells * 100) / 100));
  const [portrait, setPortrait] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const hidden = token.hidden === true;

  function commitName() {
    const next = name.trim();
    if (next && next !== token.name) actions.update(token.id, { name: next });
    else setName(token.name);
  }

  function commitSize() {
    const next = clampCells(Number(size.replace(",", ".")), cells);
    setSize(String(next));
    if (Math.abs(next - cells) < 1e-6) return;
    const units = next * gridSize;
    actions.update(token.id, { width: units, height: units });
  }

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPortrait(null);
    setUploading(true);
    const result = await uploadImage(
      roomId,
      file,
      token.characterId
        ? { kind: "portrait", characterId: token.characterId }
        : { kind: "token" },
    );
    setUploading(false);
    if (!result.ok) {
      const key: UploadErrorKey = result.error;
      setPortrait({ ok: false, text: t(`board.map.errors.${key}`) });
      return;
    }
    actions.update(token.id, { assetId: result.assetId });
    setPortrait({ ok: true, text: tk("portrait.saved") });
  }

  const input =
    "h-11 w-full rounded-md border border-border bg-background px-2";
  return (
    <div className="mt-1 flex flex-col gap-3 border-t border-border p-1 pt-3">
      {namedByCombat && <p className="text-sm">{ct("gm.nameFromCombat")}</p>}
      <div className={namedByCombat ? "hidden" : "flex flex-col gap-1"}>
        <label htmlFor="token-name" className="text-sm font-medium">
          {tk("name")}
        </label>
        <input
          id="token-name"
          value={name}
          maxLength={100}
          onChange={(event) => setName(event.target.value)}
          onBlur={commitName}
          onKeyDown={(event) => {
            if (event.key === "Enter") commitName();
          }}
          className={input}
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="token-size" className="text-sm font-medium">
          {tk("size")}
        </label>
        <input
          id="token-size"
          type="number"
          inputMode="decimal"
          min={TOKEN_MIN_CELLS}
          max={TOKEN_MAX_CELLS}
          step={0.5}
          value={size}
          onChange={(event) => setSize(event.target.value)}
          onBlur={commitSize}
          onKeyDown={(event) => {
            if (event.key === "Enter") commitSize();
          }}
          className={`${input} w-28`}
        />
        <p className="text-sm text-muted-foreground">{tk("sizeHelp")}</p>
      </div>

      <p className="text-sm">{hidden ? tk("isHidden") : tk("isShown")}</p>

      <div className="flex flex-col gap-1">
        <label htmlFor="token-portrait" className="text-sm font-medium">
          {tk("portrait.file")}
        </label>
        <input
          id="token-portrait"
          type="file"
          accept={MAP_ACCEPT}
          disabled={uploading}
          onChange={(event) => void onFile(event)}
          className="text-sm"
        />
        <p className="text-sm">
          {token.assetId ? tk("portrait.has") : tk("portrait.none")}
        </p>
        {token.assetId && (
          <div>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => {
                actions.update(token.id, { assetId: null });
                setPortrait({ ok: true, text: tk("portrait.removed") });
              }}
            >
              {tk("portrait.remove")}
            </Button>
          </div>
        )}
        <div aria-live="polite">
          {uploading && <p>{tk("portrait.uploading")}</p>}
          {portrait &&
            (portrait.ok ? (
              <p role="status">{portrait.text}</p>
            ) : (
              <p role="alert" className="font-medium">
                {portrait.text}
              </p>
            ))}
        </div>
      </div>

      <div>
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={onDeselect}
        >
          {tk("deselect")}
        </Button>
      </div>
    </div>
  );
}
