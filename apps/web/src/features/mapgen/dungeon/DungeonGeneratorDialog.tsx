import type { Dungeon } from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMapgenText } from "../../../i18n/mapgen";
import {
  DEFAULT_OPTIONS,
  DUNGEON_SIZES,
  DUNGEON_THEMES,
  generateDungeon,
  type DungeonOptions,
  type DungeonSize,
  type DungeonTheme,
  type DungeonWords,
} from "./generate";
import { renderDungeon } from "./render";
import { gmDrawing } from "./view";

const newSeed = () => 1 + Math.floor(Math.random() * 1_000_000);
const fieldClass = "h-9 rounded-md border border-border bg-background px-2";
const SWITCHES = ["secrets", "locked", "traps", "contents"] as const;

interface DungeonGeneratorDialogProps {
  /** Creates the scene with the dungeon. Returns a message if it could not. */
  onUse(dungeon: Dungeon): string | null;
  onClose(): void;
}

/** The game master's dungeon generator: choose, look it over, and keep it. */
export default function DungeonGeneratorDialog({
  onUse,
  onClose,
}: DungeonGeneratorDialogProps) {
  const text = useMapgenText();
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [options, setOptions] = useState<DungeonOptions>(() => ({
    ...DEFAULT_OPTIONS,
    seed: newSeed(),
  }));
  const [heading, setHeading] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  const words = useMemo<DungeonWords>(
    () => ({
      name: (theme, name) => text(`dungeon.name.${theme}`, { name }),
      room: (kind) => ({
        title: text(`dungeon.room.${kind}.title`),
        look: text(`dungeon.room.${kind}.look`),
        hint: text(`dungeon.room.${kind}.hint`),
      }),
      trapHere: text("dungeon.trapHere"),
      secretHere: text("dungeon.secretHere"),
      lockedHere: (number) =>
        text("dungeon.lockedHere", { number: String(number) }),
      keyHere: (number) => text("dungeon.keyHere", { number: String(number) }),
    }),
    [text],
  );
  const dungeon = useMemo(
    () => generateDungeon(options, words),
    [options, words],
  );

  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;
    // Everything revealed: the preview is the game master's to judge.
    const data = gmDrawing({
      data: dungeon,
      state: {
        revealed: dungeon.areas.map((a) => a.id),
        open: [],
        found: dungeon.doors.map((d) => d.id),
        traps: [],
      },
    });
    renderDungeon(ctx, data, { grid: true });
  }, [dungeon]);

  function change(next: Partial<DungeonOptions>) {
    setError(null);
    if (next.seed !== undefined || next.theme !== undefined) setHeading("");
    setOptions((old) => ({ ...old, ...next }));
  }

  function use() {
    const failure = onUse({
      ...dungeon,
      name: heading.trim() || dungeon.name,
    });
    setError(failure);
    if (!failure) dialog.current?.close();
  }

  const name = heading.trim() || dungeon.name;
  const rooms = dungeon.areas
    .filter((a) => a.number !== undefined)
    .sort((a, b) => a.number! - b.number!);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="dungeongen-title"
      onClose={onClose}
      className="m-auto max-h-[95dvh] w-[min(95vw,90rem)] overflow-auto rounded-lg border border-border bg-background p-4 text-foreground backdrop:bg-black/60"
    >
      <h2 id="dungeongen-title" className="text-lg font-semibold">
        {text("dungeon.title")}
      </h2>
      <p className="mb-3 text-sm text-muted-foreground">
        {text("dungeon.help")}
      </p>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          <canvas
            ref={canvas}
            width={dungeon.width * 50}
            height={dungeon.height * 50}
            role="img"
            aria-label={text("dungeon.preview", { name })}
            data-testid="dungeongen-preview"
            className="block h-auto w-full rounded-md border border-border"
          />
          <p role="status" className="text-sm">
            {text("dungeon.stats", {
              rooms: String(rooms.length),
              doors: String(dungeon.doors.length),
              traps: String(dungeon.traps.length),
            })}
          </p>
          <p className="text-sm text-muted-foreground">
            {text("dungeon.legend")}
          </p>
        </div>

        <div className="flex flex-col gap-3 lg:w-80">
          <div>
            <Button type="button" onClick={() => change({ seed: newSeed() })}>
              {text("dungeon.another")}
            </Button>
          </div>
          <label className="flex items-center justify-between gap-2 text-sm font-medium">
            {text("dungeon.size.label")}
            <select
              value={options.size}
              onChange={(event) =>
                change({ size: event.target.value as DungeonSize })
              }
              className={fieldClass}
            >
              {DUNGEON_SIZES.map((size) => (
                <option key={size} value={size}>
                  {text(`dungeon.size.${size}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 text-sm font-medium">
            {text("dungeon.theme.label")}
            <select
              value={options.theme}
              onChange={(event) =>
                change({ theme: event.target.value as DungeonTheme })
              }
              className={fieldClass}
            >
              {DUNGEON_THEMES.map((theme) => (
                <option key={theme} value={theme}>
                  {text(`dungeon.theme.${theme}`)}
                </option>
              ))}
            </select>
          </label>
          {SWITCHES.map((key) => (
            <label
              key={key}
              className="flex items-center gap-2 text-sm font-medium"
            >
              <input
                type="checkbox"
                checked={options[key]}
                onChange={(event) => change({ [key]: event.target.checked })}
              />
              {text(`dungeon.${key}`)}
            </label>
          ))}
          <label className="flex flex-col gap-1 text-sm font-medium">
            {text("dungeon.heading")}
            <input
              type="text"
              value={heading}
              maxLength={100}
              placeholder={dungeon.name}
              onChange={(event) => setHeading(event.target.value)}
              className={fieldClass}
            />
          </label>
          <details className="rounded-md border border-border px-3 py-2">
            <summary className="cursor-pointer font-semibold">
              {text("dungeon.notes")}
            </summary>
            <ol className="mt-3 flex max-h-80 flex-col gap-3 overflow-auto text-sm">
              {rooms.map((room) => (
                <li key={room.id}>
                  <h3 className="font-semibold">
                    {room.title
                      ? text("panel.roomTitled", {
                          number: String(room.number),
                          title: room.title,
                        })
                      : text("panel.room", { number: String(room.number) })}
                  </h3>
                  {room.note && (
                    <p className="whitespace-pre-line">{room.note}</p>
                  )}
                </li>
              ))}
            </ol>
          </details>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-2 font-medium">
          {error}
        </p>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => dialog.current?.close()}
        >
          {text("cancel")}
        </Button>
        <Button type="button" onClick={use}>
          {text("dungeon.use")}
        </Button>
      </div>
    </dialog>
  );
}
