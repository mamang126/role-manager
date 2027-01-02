import { Button } from "@role-manager/ui";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { useMapgenText } from "../../../i18n/mapgen";
import { mapImage } from "../export";
import { MapNameField, mapName } from "../MapNameField";
import { createNamer } from "../names";
import { pick } from "../random";
import {
  DEFAULT_OPTIONS,
  FEATURES,
  HEIGHT,
  SIZES,
  WIDTH,
  generateTown,
  population,
  type DistrictKind,
  type Town,
  type TownOptions,
  type TownSize,
  type TownWords,
} from "./generate";
import { suggestPlaces, type Place, type PlaceKind } from "./places";
import {
  COLOR_KEYS,
  DEFAULT_VIEW,
  PALETTES,
  TOWN_STYLE_IDS,
  VIEWS,
  renderTown,
  type Palette,
  type TownStyleId,
} from "./render";
import { warpPoint, warpTown, type Warp } from "./warp";

const newSeed = () => 1 + Math.floor(Math.random() * 1_000_000);
const fieldClass = "h-9 rounded-md border border-border bg-background px-2";

/** A place marked by the game master, and the warps that came before it was put there. */
type Marker = Place & { id: number; after: number };
type Tool = "none" | "place" | "warp";

interface TownGeneratorDialogProps {
  /** A name already typed for the scene, if any. */
  initialName: string;
  /** What the map of a place starts with, taken from its kingdom. */
  initialOptions?: Partial<TownOptions> | undefined;
  /** Creates the scene with the image. Resolves to a message if it could not. */
  onUse(file: File, name: string): Promise<string | null>;
  onClose(): void;
}

function Section({
  title,
  open,
  children,
}: {
  title: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open} className="rounded-md border border-border px-3 py-2">
      <summary className="cursor-pointer font-semibold">{title}</summary>
      <div className="mt-3 flex flex-col gap-3">{children}</div>
    </details>
  );
}

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange(checked: boolean): void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm font-medium">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}

/** The places suggested for a town, named in the language of the interface. */
function placesOf(
  town: Town,
  seed: number,
  text: ReturnType<typeof useMapgenText>,
): Place[] {
  const signs = text("town.signs").split("|");
  const namer = createNamer();
  return suggestPlaces(town, seed, (kind: PlaceKind, rng) =>
    text(`town.place.${kind}`, {
      name:
        kind === "tavern" || kind === "inn"
          ? signs.splice(Math.floor(rng() * signs.length), 1)[0]!
          : namer(rng),
    }),
  );
}

/** The game master's town generator: choose, retouch, and keep the one that is liked. */
export default function TownGeneratorDialog({
  initialName,
  initialOptions,
  onUse,
  onClose,
}: TownGeneratorDialogProps) {
  const text = useMapgenText();
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const nextId = useRef(1);
  const [options, setOptions] = useState<TownOptions>(() => ({
    ...DEFAULT_OPTIONS,
    seed: newSeed(),
    ...initialOptions,
  }));
  const [style, setStyle] = useState<TownStyleId>("parchment");
  const [colors, setColors] = useState<Partial<Palette>>({});
  const [view, setView] = useState(DEFAULT_VIEW);
  const [typed, setTyped] = useState(initialName.slice(0, 40) || null);
  const [renames, setRenames] = useState<Partial<Record<DistrictKind, string>>>(
    {},
  );
  /** The places as the game master left them; `null` while they are the suggested ones. */
  const [edited, setEdited] = useState<Marker[] | null>(null);
  const [warps, setWarps] = useState<Warp[]>([]);
  /** The warp being dragged. */
  const [draft, setDraft] = useState<Warp | null>(null);
  const [tool, setTool] = useState<Tool>("none");
  const [brush, setBrush] = useState(120);
  const [hover, setHover] = useState<[number, number] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  const base = useMemo(() => {
    const word = (kind: DistrictKind) => (name: string) =>
      text(`town.district.${kind}`, { name });
    const words = new Proxy({} as TownWords, {
      get: (_, kind) => word(kind as DistrictKind),
    });
    return generateTown(options, words);
  }, [options, text]);

  /** Every map comes with its places, and the same map always with the same ones. */
  const suggested = useMemo<Marker[]>(
    () =>
      placesOf(base, base.seed, text).map((place, n) => ({
        ...place,
        // Below zero, so they never clash with the ones marked by hand.
        id: -1 - n,
        after: 0,
      })),
    [base, text],
  );
  const places = edited ?? suggested;
  const setPlaces = (next: (old: Marker[]) => Marker[]) =>
    setEdited((old) => next(old ?? suggested));

  const allWarps = useMemo(
    () => (draft ? [...warps, draft] : warps),
    [warps, draft],
  );
  const town = useMemo(() => {
    const warped = warpTown(base, allWarps);
    return {
      ...warped,
      districts: warped.districts.map((d) => ({
        ...d,
        // The castle is named after the town, also when the game master names it.
        name:
          renames[d.kind] ??
          (d.kind === "castle" && typed?.trim()
            ? text("town.district.castle", { name: typed.trim() })
            : d.name),
      })),
    };
  }, [base, allWarps, renames, typed, text]);

  const look = useMemo(
    () => ({
      ...view,
      palette: { ...PALETTES[style], ...colors },
      heading: typed ?? "",
      markers: places.map((place) => {
        const [x, y] = warpPoint(
          [place.x, place.y],
          allWarps.slice(place.after),
        );
        return { name: place.name, x, y };
      }),
    }),
    [view, style, colors, typed, places, allWarps],
  );

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (ctx) renderTown(ctx, town, look);
  }, [town, look]);

  /** A different layout starts from scratch: retouches and names belong to the old one. */
  function change(next: Partial<TownOptions>) {
    setError(null);
    const layout = next.seed !== undefined || next.size !== undefined;
    if (layout) {
      setEdited(null);
      setWarps([]);
    }
    if (layout || next.nameSeed !== undefined) setRenames({});
    setOptions((old) => ({ ...old, ...next }));
  }

  function surprise() {
    const chance = () => Math.random() < 0.5;
    change({
      seed: newSeed(),
      size: pick(Math.random, SIZES),
      ...Object.fromEntries(FEATURES.map((feature) => [feature, chance()])),
    });
  }

  function suggest() {
    const found = placesOf(town, newSeed(), text);
    setPlaces(() =>
      found.map((place) => ({
        ...place,
        id: nextId.current++,
        after: warps.length,
      })),
    );
    setView((old) => ({ ...old, places: true }));
  }

  function pointAt(event: PointerEvent<HTMLCanvasElement>): [number, number] {
    const box = event.currentTarget.getBoundingClientRect();
    return [
      ((event.clientX - box.left) * WIDTH) / box.width,
      ((event.clientY - box.top) * HEIGHT) / box.height,
    ];
  }

  function onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    const [x, y] = pointAt(event);
    if (tool === "place") {
      const place = {
        x,
        y,
        name: text("town.placeNew"),
        id: nextId.current++,
        after: warps.length,
      };
      setPlaces((old) => [...old, place]);
      setView((old) => ({ ...old, places: true }));
    } else if (tool === "warp") {
      event.currentTarget.setPointerCapture(event.pointerId);
      setDraft({ x, y, dx: 0, dy: 0, radius: brush });
    }
  }

  function onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    if (tool !== "warp") return;
    const [x, y] = pointAt(event);
    setHover([x, y]);
    if (draft) setDraft({ ...draft, dx: x - draft.x, dy: y - draft.y });
  }

  function onPointerUp() {
    if (draft && Math.hypot(draft.dx, draft.dy) > 3)
      setWarps((old) => [...old, draft]);
    setDraft(null);
  }

  function undo() {
    const left = warps.length - 1;
    // The suggested places were there before any warp: only edited ones need moving.
    setEdited(
      (old) =>
        old && old.map((p) => ({ ...p, after: Math.min(p.after, left) })),
    );
    setWarps(warps.slice(0, left));
  }

  function clearWarps() {
    setEdited((old) => old && old.map((p) => ({ ...p, after: 0 })));
    setWarps([]);
  }

  async function use() {
    setSaving(true);
    setError(null);
    const failure = await mapImage("pueblo", (ctx) =>
      renderTown(ctx, town, look),
    )
      .then((file) => onUse(file, mapName(typed, town.name)))
      .catch(() => text("uploadFailed"));
    setSaving(false);
    if (failure) setError(failure);
    else dialog.current?.close();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="towngen-title"
      onClose={onClose}
      onCancel={(event) => {
        // Escape first leaves the tool in use; closing would lose the retouches.
        if (tool === "none") return;
        event.preventDefault();
        setTool("none");
      }}
      className="m-auto max-h-[95dvh] w-[min(95vw,90rem)] overflow-auto rounded-lg border border-border bg-background p-4 text-foreground backdrop:bg-black/60"
    >
      <h2 id="towngen-title" className="text-lg font-semibold">
        {text("town.title")}
      </h2>
      <p className="mb-3 text-sm text-muted-foreground">{text("town.help")}</p>
      <MapNameField
        label={text("town.heading")}
        typed={typed}
        generated={town.name}
        maxLength={40}
        onChange={setTyped}
      />
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        {/* The map stays in sight while the options below or beside it are changed. */}
        <div className="sticky -top-4 z-10 min-w-0 flex-1 bg-background pt-4 [@media(max-height:600px)]:static">
          <div className="relative overflow-hidden rounded-md border border-border">
            <canvas
              ref={canvas}
              width={WIDTH}
              height={HEIGHT}
              role="img"
              aria-label={text("town.preview", {
                name: mapName(typed, town.name),
              })}
              data-testid="towngen-preview"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={() => setDraft(null)}
              onPointerLeave={() => setHover(null)}
              className={`block h-auto w-full ${
                tool === "none" ? "" : "cursor-crosshair touch-none"
              }`}
            />
            {tool === "warp" && hover && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed border-red-600"
                style={{
                  left: `${(hover[0] / WIDTH) * 100}%`,
                  top: `${(hover[1] / HEIGHT) * 100}%`,
                  width: `${((brush * 2) / WIDTH) * 100}%`,
                }}
              />
            )}
          </div>
          <p role="status" className="min-h-5 text-sm">
            {saving
              ? text("saving")
              : tool === "place"
                ? text("town.placeAdding")
                : tool === "warp"
                  ? text("town.warping")
                  : text("town.stats", {
                      buildings: String(town.buildings.length),
                      people: String(population(town)),
                    })}
          </p>
        </div>

        <div className="flex flex-col gap-3 lg:w-72">
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => change({ seed: newSeed() })}>
              {text("town.another")}
            </Button>
            <Button type="button" variant="outline" onClick={surprise}>
              {text("town.random")}
            </Button>
          </div>

          <Section title={text("town.section.content")} open>
            <label className="flex items-center justify-between gap-2 text-sm font-medium">
              {text("town.size.label")}
              <select
                value={options.size}
                onChange={(event) =>
                  change({ size: event.target.value as TownSize })
                }
                className={fieldClass}
              >
                {SIZES.map((size) => (
                  <option key={size} value={size}>
                    {text(`town.size.${size}`)}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              {FEATURES.map((feature) => (
                <Check
                  key={feature}
                  label={text(`town.feature.${feature}`)}
                  checked={options[feature]}
                  onChange={(checked) => change({ [feature]: checked })}
                />
              ))}
            </div>
          </Section>

          <Section title={text("town.section.look")}>
            <label className="flex items-center justify-between gap-2 text-sm font-medium">
              {text("town.style.label")}
              <select
                value={style}
                onChange={(event) => {
                  setStyle(event.target.value as TownStyleId);
                  setColors({});
                }}
                className={fieldClass}
              >
                {TOWN_STYLE_IDS.map((id) => (
                  <option key={id} value={id}>
                    {text(`town.style.${id}`)}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="grid grid-cols-2 gap-2">
              <legend className="mb-1 text-sm font-medium">
                {text("town.colors")}
              </legend>
              {COLOR_KEYS.map((key) => (
                <label key={key} className="flex items-center gap-2 text-sm">
                  <input
                    type="color"
                    value={look.palette[key]}
                    onChange={(event) =>
                      setColors((old) => ({
                        ...old,
                        [key]: event.target.value,
                      }))
                    }
                    className="h-8 w-10 shrink-0 cursor-pointer"
                  />
                  {text(`town.color.${key}`)}
                </label>
              ))}
            </fieldset>
            <Button
              type="button"
              variant="outline"
              disabled={!Object.keys(colors).length}
              onClick={() => setColors({})}
            >
              {text("town.colorsReset")}
            </Button>
            {VIEWS.map((key) => (
              <Check
                key={key}
                label={text(`town.view.${key}`)}
                checked={view[key]}
                onChange={(checked) =>
                  setView((old) => ({ ...old, [key]: checked }))
                }
              />
            ))}
          </Section>

          <Section title={text("town.section.names")}>
            {town.districts.map((district, n) => (
              <input
                key={district.kind}
                type="text"
                aria-label={text("town.districtName", {
                  number: String(n + 1),
                })}
                value={district.name}
                maxLength={40}
                onChange={(event) =>
                  setRenames((old) => ({
                    ...old,
                    [district.kind]: event.target.value,
                  }))
                }
                className={fieldClass}
              />
            ))}
            <Button
              type="button"
              variant="outline"
              onClick={() => change({ nameSeed: options.nameSeed + 1 })}
            >
              {text("town.reroll")}
            </Button>

            <h3 className="text-sm font-semibold">{text("town.places")}</h3>
            {places.length > 0 && (
              <ol className="flex flex-col gap-2">
                {places.map((place, n) => (
                  <li key={place.id} className="flex items-center gap-2">
                    <span aria-hidden="true" className="w-5 text-sm">
                      {n + 1}
                    </span>
                    <input
                      type="text"
                      aria-label={text("town.placeName", {
                        number: String(n + 1),
                      })}
                      value={place.name}
                      maxLength={40}
                      onChange={(event) =>
                        setPlaces((old) =>
                          old.map((p) =>
                            p.id === place.id
                              ? { ...p, name: event.target.value }
                              : p,
                          ),
                        )
                      }
                      className={`${fieldClass} min-w-0 flex-1`}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      aria-label={text("town.placeRemove", {
                        number: String(n + 1),
                      })}
                      onClick={() =>
                        setPlaces((old) => old.filter((p) => p.id !== place.id))
                      }
                    >
                      ×
                    </Button>
                  </li>
                ))}
              </ol>
            )}
            <Button
              type="button"
              variant={tool === "place" ? "default" : "outline"}
              aria-pressed={tool === "place"}
              onClick={() => setTool(tool === "place" ? "none" : "place")}
            >
              {text("town.placeAdd")}
            </Button>
            <Button type="button" variant="outline" onClick={suggest}>
              {text("town.placeSuggest")}
            </Button>
          </Section>

          <Section title={text("town.section.edit")}>
            <Button
              type="button"
              variant={tool === "warp" ? "default" : "outline"}
              aria-pressed={tool === "warp"}
              onClick={() => setTool(tool === "warp" ? "none" : "warp")}
            >
              {text("town.warp")}
            </Button>
            <label className="flex flex-col gap-1 text-sm font-medium">
              {text("town.warpSize")}
              <input
                type="range"
                min={40}
                max={300}
                value={brush}
                onChange={(event) => setBrush(Number(event.target.value))}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={!warps.length}
                onClick={undo}
              >
                {text("town.warpUndo")}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!warps.length}
                onClick={clearWarps}
              >
                {text("town.warpReset")}
              </Button>
            </div>
          </Section>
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
        <Button type="button" disabled={saving} onClick={() => void use()}>
          {text("use")}
        </Button>
      </div>
    </dialog>
  );
}
