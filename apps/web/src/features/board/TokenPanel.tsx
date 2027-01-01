import { BOARD_MAX_TOKENS } from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { Plus, Users } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { inputClass as fieldClass } from "../../components/Field";
import { useLayoutText } from "../../i18n/boardLayout";
import { useTokenText } from "../../i18n/tokens";
import { roomCharactersQuery } from "../characters/api";
import type { BoardToken } from "./boardState";
import { ColorChoice } from "./ColorChoice";
import { groupAction } from "./groupToken";
import {
  DEFAULT_TOKEN_COLOR,
  characterColor,
  freeSpot,
  nextName,
} from "./tokenGeometry";
import { isPendingId } from "./tokenOutbox";
import type { NewToken } from "./tokenUndo";
import type { TokenActions, TokenNotice } from "./useBoardConnection";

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
  /** On a kingdom map: the button of the group token (D-89). */
  group: boolean;
  /** Puts the keyboard focus on the card of the chosen token, next to it on the map. */
  onFocusCard(): void;
}

/** The token of the group is this many cells wide: it stands for all of them on a map of a realm. */
const GROUP_CELLS = 2;
const GROUP_COLOR = "#16a34a";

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
  group,
  onFocusCard,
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

  // One token for the whole group, or away with it (D-89). Undo is the usual one.
  const groupName = tk("group.name");
  const toggle = groupAction(tokens, groupName);
  function toggleGroup() {
    if (toggle.kind === "remove") actions.remove(toggle.tokenId);
    else if (toggle.kind === "add") {
      const size = gridSize * GROUP_CELLS;
      const at = freeSpot(place(size), tokens, size);
      actions.add({
        ...at,
        width: size,
        height: size,
        hidden: false,
        name: groupName,
        color: GROUP_COLOR,
        characterId: null,
        assetId: null,
      });
    }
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

      {group && (
        <div className="flex flex-col gap-1">
          <button
            type="button"
            aria-pressed={toggle.kind !== "add"}
            disabled={toggle.kind === "wait"}
            onClick={toggleGroup}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60"
          >
            <Users aria-hidden="true" className="size-4" />
            {toggle.kind === "add" ? tk("group.add") : tk("group.remove")}
          </button>
          <p className="text-sm text-muted-foreground">{tk("group.help")}</p>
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

      {selected && !isPendingId(selected.id) && (
        <button type="button" className={tile} onClick={onFocusCard}>
          {tk("card.goTo", { name: selected.name })}
        </button>
      )}
    </section>
  );
}
