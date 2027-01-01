import { Button } from "@role-manager/ui";
import type { MapPlace } from "@role-manager/protocol";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMapgenText } from "../../i18n/mapgen";
import {
  DEFAULT_OPTIONS,
  HEIGHT,
  LIMITS,
  TERRAINS,
  WIDTH,
  generateRealm,
  type Amount,
  type Realm,
  type RealmOptions,
  type RealmWords,
  type Terrain,
} from "./generate";
import { exportRealm } from "./export";
import { MapNameField, mapName } from "./MapNameField";
import { realmPlaces } from "./realmPlaces";
import { STYLE_IDS, renderRealm, type StyleId } from "./render";

const newSeed = () => 1 + Math.floor(Math.random() * 1_000_000);
/** Waits for a slider to settle: generating a map takes a moment. */
const DEBOUNCE_MS = 120;
const fieldClass = "h-9 rounded-md border border-border bg-background px-2";

interface MapGeneratorDialogProps {
  /** A name already typed for the scene, if any. */
  initialName: string;
  /** Creates the scene with the image. Resolves to a message if it could not. */
  onUse(file: File, name: string, places: MapPlace[]): Promise<string | null>;
  onClose(): void;
}

/** The game master's map generator: choose, look, and keep the one that is liked. */
export default function MapGeneratorDialog({
  initialName,
  onUse,
  onClose,
}: MapGeneratorDialogProps) {
  const text = useMapgenText();
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [options, setOptions] = useState<RealmOptions>(() => ({
    ...DEFAULT_OPTIONS,
    seed: newSeed(),
  }));
  const [style, setStyle] = useState<StyleId>("watercolor");
  const [labels, setLabels] = useState(true);
  const [plate, setPlate] = useState(true);
  const [typed, setTyped] = useState(initialName.slice(0, 40) || null);
  /** The map drawn and the options it was made with: stale while they differ. */
  const [made, setMade] = useState<{ realm: Realm; from: RealmOptions }>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stale = made?.from !== options;

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  useEffect(() => {
    const word = (key: keyof RealmWords) => (name: string) =>
      text(`words.${key}`, { name });
    const words: RealmWords = {
      realm: word("realm"),
      sea: word("sea"),
      lake: word("lake"),
      forest: word("forest"),
      mountains: word("mountains"),
      port: word("port"),
      riverside: word("riverside"),
      villa: word("villa"),
      ruins: word("ruins"),
      tower: word("tower"),
      cave: word("cave"),
    };
    const timer = setTimeout(
      () => setMade({ realm: generateRealm(options, words), from: options }),
      DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [options, text]);

  const look = useMemo(
    () => ({ style, labels, title: plate, heading: typed ?? "" }),
    [style, labels, plate, typed],
  );

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (ctx && made) renderRealm(ctx, made.realm, look);
  }, [made, look]);

  function change(next: Partial<RealmOptions>) {
    setError(null);
    setOptions((old) => ({ ...old, ...next }));
  }

  async function use() {
    if (!made) return;
    setSaving(true);
    setError(null);
    const name = mapName(typed, made.realm.name);
    const places = realmPlaces(made.realm);
    const failure = await exportRealm(made.realm, look)
      .then((file) => onUse(file, name, places))
      .catch(() => text("uploadFailed"));
    setSaving(false);
    if (failure) setError(failure);
    else dialog.current?.close();
  }

  function count(key: "cities" | "villages" | "landmarks") {
    return (
      <label className="flex flex-col gap-1 text-sm font-medium">
        <span className="flex justify-between gap-2">
          {text(`${key}`)}
          <span aria-hidden="true">{options[key]}</span>
        </span>
        <input
          type="range"
          aria-label={text(`${key}`)}
          min={0}
          max={LIMITS[key]}
          value={options[key]}
          onChange={(event) => change({ [key]: Number(event.target.value) })}
        />
      </label>
    );
  }

  function amount(key: "forests" | "mountains" | "rivers") {
    return (
      <label className="flex items-center justify-between gap-2 text-sm font-medium">
        {text(`${key}`)}
        <select
          value={options[key]}
          onChange={(event) =>
            change({ [key]: Number(event.target.value) as Amount })
          }
          className={fieldClass}
        >
          {([0, 1, 2, 3] as const).map((level) => (
            <option key={level} value={level}>
              {text(`amount.${level}`)}
            </option>
          ))}
        </select>
      </label>
    );
  }

  function check(
    label: string,
    checked: boolean,
    onChange: (checked: boolean) => void,
  ) {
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

  return (
    <dialog
      ref={dialog}
      aria-labelledby="mapgen-title"
      onClose={onClose}
      className="m-auto max-h-[95dvh] w-[min(95vw,80rem)] overflow-auto rounded-lg border border-border bg-background p-4 text-foreground backdrop:bg-black/60"
    >
      <h2 id="mapgen-title" className="text-lg font-semibold">
        {text("title")}
      </h2>
      <p className="mb-3 text-sm text-muted-foreground">{text("help")}</p>
      <MapNameField
        label={text("heading")}
        typed={typed}
        generated={made?.realm.name ?? ""}
        maxLength={40}
        onChange={setTyped}
      />
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          <canvas
            ref={canvas}
            width={WIDTH}
            height={HEIGHT}
            role="img"
            aria-label={text("preview", {
              name: mapName(typed, made?.realm.name ?? ""),
            })}
            data-testid="mapgen-preview"
            data-ready={!stale}
            className="h-auto w-full rounded-md border border-border"
          />
          <p role="status" className="min-h-5 text-sm">
            {saving ? text("saving") : stale ? text("working") : ""}
          </p>
        </div>

        <div className="flex flex-col gap-3 lg:w-64">
          <Button type="button" onClick={() => change({ seed: newSeed() })}>
            {text("another")}
          </Button>
          <label className="flex items-center justify-between gap-2 text-sm font-medium">
            {text("terrain.label")}
            <select
              value={options.terrain}
              onChange={(event) =>
                change({ terrain: event.target.value as Terrain })
              }
              className={fieldClass}
            >
              {TERRAINS.map((terrain) => (
                <option key={terrain} value={terrain}>
                  {text(`terrain.${terrain}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 text-sm font-medium">
            {text("style.label")}
            <select
              value={style}
              onChange={(event) => setStyle(event.target.value as StyleId)}
              className={fieldClass}
            >
              {STYLE_IDS.map((id) => (
                <option key={id} value={id}>
                  {text(`style.${id}`)}
                </option>
              ))}
            </select>
          </label>
          {count("cities")}
          {count("villages")}
          {count("landmarks")}
          {amount("forests")}
          {amount("mountains")}
          {amount("rivers")}
          {check(text("roads"), options.roads, (roads) => change({ roads }))}
          {check(text("labels"), labels, setLabels)}
          {check(text("plate"), plate, setPlate)}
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
        <Button
          type="button"
          disabled={stale || saving}
          onClick={() => void use()}
        >
          {text("use")}
        </Button>
      </div>
    </dialog>
  );
}
