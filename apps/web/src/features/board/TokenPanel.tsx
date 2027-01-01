import { BOARD_MAX_TOKENS } from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { Plus } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { inputClass as fieldClass } from "../../components/Field";
import { useLayoutText } from "../../i18n/boardLayout";
import { useTokenText } from "../../i18n/tokens";
import { roomCharactersQuery } from "../characters/api";
import type { BoardToken } from "./boardState";
import {
  DEFAULT_TOKEN_COLOR,
  TOKEN_COLORS,
  TOKEN_MAX_CELLS,
  TOKEN_MIN_CELLS,
  characterColor,
  clampCells,
  freeSpot,
  nextName,
} from "./tokenGeometry";
import { isPendingId } from "./tokenOutbox";
import type { NewToken } from "./tokenUndo";
import type { TokenActions, TokenNotice } from "./useBoardConnection";
import { MAP_ACCEPT, uploadImage, type UploadErrorKey } from "./uploadMap";

/** Ready-made names for the usual extras of a game; the key is their translation. */
const QUICK_TOKENS = [
  "enemy",
  "goblin",
  "orc",
  "skeleton",
  "bandit",
  "wolf",
  "guard",
  "villager",
] as const;

const inputClass =
  "h-9 w-full max-w-64 rounded-md border border-border bg-background px-2";

/** The colour buttons say their name in words: colour alone says nothing to everyone (NF-6). */
function ColorChoice({
  label,
  value,
  onChange,
  compact = false,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
  /** Only the swatches, each a 44 px target; the name is for screen readers. */
  compact?: boolean;
}) {
  const tk = useTokenText();
  return (
    <div
      role="group"
      aria-label={label}
      className={compact ? "flex flex-wrap" : "flex flex-wrap gap-2"}
    >
      {TOKEN_COLORS.map((color) => {
        const chosen = color.value === value;
        if (compact)
          return (
            <button
              key={color.id}
              type="button"
              aria-pressed={chosen}
              onClick={() => onChange(color.value)}
              className="group grid size-11 place-items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span
                aria-hidden="true"
                className={`size-7 rounded-full border border-black/30 ${
                  chosen
                    ? "ring-2 ring-foreground ring-offset-2 ring-offset-card"
                    : ""
                }`}
                style={{ backgroundColor: color.value }}
              />
              <span className="sr-only">{tk(`colors.${color.id}`)}</span>
            </button>
          );
        return (
          <button
            key={color.id}
            type="button"
            aria-pressed={chosen}
            onClick={() => onChange(color.value)}
            className={`flex h-9 items-center gap-1 rounded-md border px-2 text-sm ${
              chosen
                ? "border-2 border-foreground font-semibold"
                : "border-border"
            }`}
          >
            <span
              aria-hidden="true"
              className="inline-block size-4 rounded-full border border-black/30"
              style={{ backgroundColor: color.value }}
            />
            {tk(`colors.${color.id}`)}
          </button>
        );
      })}
    </div>
  );
}

interface EditorProps {
  roomId: string;
  token: BoardToken;
  gridSize: number;
  actions: TokenActions;
  onSelect(id: string | null): void;
}

/** What can be changed in the chosen token. Each change is one action, saved at once. */
function TokenEditor({
  roomId,
  token,
  gridSize,
  actions,
  onSelect,
}: EditorProps) {
  const tk = useTokenText();
  const { t } = useTranslation();
  const cells = token.width / gridSize;
  const [name, setName] = useState(token.name);
  const [size, setSize] = useState(String(Math.round(cells * 100) / 100));
  const [confirming, setConfirming] = useState(false);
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

  return (
    <section
      aria-labelledby="token-editor-title"
      className="flex flex-col gap-3 rounded-md border border-border p-3"
    >
      <h3 id="token-editor-title" className="font-semibold">
        {tk("selected", { name: token.name })}
      </h3>

      <div className="flex flex-col gap-1">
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
          className={inputClass}
        />
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">{tk("color")}</span>
        <ColorChoice
          label={tk("color")}
          value={token.color}
          onChange={(color) => {
            if (color !== token.color) actions.update(token.id, { color });
          }}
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
          className="h-9 w-24 rounded-md border border-border bg-background px-2"
        />
        <p className="text-sm text-muted-foreground">{tk("sizeHelp")}</p>
      </div>

      <div className="flex flex-col gap-1">
        <div>
          <Button
            type="button"
            variant="outline"
            onClick={() => actions.update(token.id, { hidden: !hidden })}
          >
            {hidden ? tk("show") : tk("hide")}
          </Button>
        </div>
        <p role="status" className="text-sm">
          {hidden ? tk("isHidden") : tk("isShown")}
        </p>
      </div>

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

      <div className="flex flex-col gap-2">
        {confirming ? (
          <div
            role="alertdialog"
            aria-label={tk("remove")}
            className="flex flex-col gap-2"
          >
            <p className="font-medium">
              {tk("confirmRemove", { name: token.name })}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={() => {
                  setConfirming(false);
                  actions.remove(token.id);
                  onSelect(null);
                }}
              >
                {tk("confirmYes")}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirming(false)}
              >
                {tk("confirmNo")}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirming(true)}
            >
              {tk("remove")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => onSelect(null)}
            >
              {tk("deselect")}
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}

interface TokenPanelProps {
  roomId: string;
  tokens: BoardToken[];
  gridSize: number;
  selectedId: string | null;
  onSelect(id: string | null): void;
  actions: TokenActions;
  snap: boolean;
  /** With no grid on the map there is nothing to snap to. */
  gridHidden: boolean;
  onSnap(snap: boolean): void;
  notice: TokenNotice | undefined;
  onDismissNotice(): void;
  /** Where the new token goes: the centre of what the game master sees. */
  place(size: number): { x: number; y: number };
  /** Arrow keys on the list move the chosen token, like on the board. */
  onListKeyDown(event: React.KeyboardEvent): void;
}

/**
 * Tokens of the scene being prepared, in the tray of the «Fichas» tool: add them (from the
 * room's characters, a quick one or a plain one), choose one to change or move. Everything
 * goes through the board socket; what is seen is already the optimistic result (see
 * `tokenOutbox`). Undo is on the board, next to the zoom.
 */
export function TokenPanel({
  roomId,
  tokens,
  gridSize,
  selectedId,
  onSelect,
  actions,
  snap,
  gridHidden,
  onSnap,
  notice,
  onDismissNotice,
  place,
  onListKeyDown,
}: TokenPanelProps) {
  const tk = useTokenText();
  const l = useLayoutText();
  const { t } = useTranslation();
  const characters = useQuery(roomCharactersQuery(roomId)).data;
  const [genericName, setGenericName] = useState("");
  const [genericColor, setGenericColor] = useState<string>(DEFAULT_TOKEN_COLOR);
  const [other, setOther] = useState(false);
  const selected = tokens.find((token) => token.id === selectedId);

  function add(
    token: Pick<NewToken, "name" | "color" | "characterId" | "assetId">,
  ) {
    const at = freeSpot(place(gridSize), tokens, gridSize);
    actions.add({
      x: at.x,
      y: at.y,
      width: gridSize,
      height: gridSize,
      hidden: false,
      ...token,
    });
  }

  // Several in a row: each one numbered and on its own square.
  function addQuick(base: string) {
    const at = freeSpot(place(gridSize), tokens, gridSize);
    actions.add({
      ...at,
      width: gridSize,
      height: gridSize,
      hidden: false,
      name: nextName(
        base,
        tokens.map((token) => token.name),
      ),
      color: genericColor,
      characterId: null,
      assetId: null,
    });
  }

  function addCharacter(id: string, name: string) {
    // A portrait already uploaded for this character on this scene is reused.
    const known = tokens.find(
      (token) => token.characterId === id && token.assetId,
    );
    add({
      name: name || t("characters.untitled"),
      color: characterColor(id),
      characterId: id,
      assetId: known?.assetId ?? null,
    });
  }

  const tile =
    "flex min-h-11 w-full items-center gap-2 rounded-lg bg-secondary px-3 text-left text-sm font-semibold text-secondary-foreground hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60";

  return (
    <section
      aria-labelledby="token-panel-title"
      className="flex flex-col gap-4"
    >
      <div>
        <h2 id="token-panel-title" className="text-base font-semibold">
          {tk("title")}
        </h2>
        <p className="text-sm text-muted-foreground">{tk("addedAtCenter")}</p>
      </div>

      {notice && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2 text-sm font-medium"
        >
          <span>{tk(`notices.${notice.reason}`)}</span>
          <Button type="button" variant="outline" onClick={onDismissNotice}>
            {tk("dismiss")}
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-muted-foreground">
          {tk("fromCharacters")}
        </h3>
        {characters && characters.length === 0 && (
          <p className="text-sm">{tk("noCharacters")}</p>
        )}
        <ul className="flex flex-col gap-1">
          {characters?.map((character) => {
            const name = character.name || t("characters.untitled");
            const onBoard = tokens.some(
              (token) => token.characterId === character.id,
            );
            return (
              <li key={character.id}>
                <button
                  type="button"
                  className={tile}
                  disabled={onBoard}
                  onClick={() => addCharacter(character.id, character.name)}
                >
                  <span
                    aria-hidden="true"
                    className="size-4 shrink-0 rounded-full border border-black/30"
                    style={{ backgroundColor: characterColor(character.id) }}
                  />
                  {onBoard
                    ? tk("onBoard", { name })
                    : tk("addCharacter", { name })}
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-muted-foreground">
          {tk("quickTitle")}
        </h3>
        <ul className="grid grid-cols-2 gap-1">
          {QUICK_TOKENS.map((id) => {
            const name = tk(`quick.${id}`);
            return (
              <li key={id}>
                <button
                  type="button"
                  className={tile}
                  aria-label={tk("quickAdd", { name })}
                  onClick={() => addQuick(name)}
                >
                  <span
                    aria-hidden="true"
                    className="size-3 shrink-0 rounded-full border border-black/30"
                    style={{ backgroundColor: genericColor }}
                  />
                  {name}
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold text-muted-foreground">
          {l("tokens.color")}
        </h3>
        <ColorChoice
          compact
          label={tk("genericColor")}
          value={genericColor}
          onChange={setGenericColor}
        />
      </div>

      <div className="flex flex-col gap-2">
        <button
          type="button"
          aria-expanded={other}
          className={tile}
          onClick={() => setOther(!other)}
        >
          <Plus aria-hidden="true" className="size-4" />
          {l("tokens.other")}
        </button>
        <form
          hidden={!other}
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            add({
              name: genericName.trim() || tk("genericDefault"),
              color: genericColor,
              characterId: null,
              assetId: null,
            });
            setGenericName("");
          }}
        >
          <label htmlFor="generic-token-name" className="text-sm font-medium">
            {tk("genericName")}
          </label>
          <input
            id="generic-token-name"
            value={genericName}
            maxLength={100}
            placeholder={tk("genericDefault")}
            onChange={(event) => setGenericName(event.target.value)}
            className={fieldClass}
          />
          <div>
            <Button type="submit" className="h-11">
              {tk("addGeneric")}
            </Button>
          </div>
        </form>
      </div>

      <div className="flex flex-col gap-1">
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={snap}
            disabled={gridHidden}
            onChange={(event) => onSnap(event.target.checked)}
            className="size-5"
          />
          {tk("snap")}
        </label>
        <p className="text-sm text-muted-foreground">
          {tk("count", { tokens: tokens.length, max: BOARD_MAX_TOKENS })}
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <h3
          id="token-list-title"
          className="text-sm font-semibold text-muted-foreground"
        >
          {tk("listLabel")}
        </h3>
        {tokens.length === 0 ? (
          <p className="text-sm">{tk("listEmpty")}</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{tk("listHelp")}</p>
            <ul
              aria-labelledby="token-list-title"
              className="flex max-h-48 flex-col gap-1 overflow-y-auto"
              onKeyDown={onListKeyDown}
            >
              {tokens.map((token) => (
                <li key={token.id}>
                  <button
                    type="button"
                    aria-pressed={token.id === selectedId}
                    disabled={isPendingId(token.id)}
                    onClick={() =>
                      onSelect(token.id === selectedId ? null : token.id)
                    }
                    className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      token.id === selectedId
                        ? "bg-primary font-semibold text-primary-foreground"
                        : "bg-secondary text-secondary-foreground hover:bg-border"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="inline-block size-4 shrink-0 rounded-full border border-black/30"
                      style={{ backgroundColor: token.color }}
                    />
                    {token.hidden
                      ? tk("hiddenSuffix", { name: token.name })
                      : token.name}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {selected && !isPendingId(selected.id) ? (
        <TokenEditor
          key={`${selected.id}|${selected.name}|${selected.width}`}
          roomId={roomId}
          token={selected}
          gridSize={gridSize}
          actions={actions}
          onSelect={onSelect}
        />
      ) : (
        <p className="text-sm text-muted-foreground">{tk("nothingSelected")}</p>
      )}
    </section>
  );
}
