import type { CombatAction } from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { inputClass } from "../../components/Field";
import { useCombatText } from "../../i18n/combat";
import { roomCharactersQuery } from "../characters/api";
import { bestiaryQuery } from "./api";
import type { CombatScene } from "./CombatPanel";

const SHOWN = 8;

/** Without accents or case, so «aguila» finds «Águila». */
const plain = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function AddCombatants({
  roomId,
  present,
  open,
  scene,
  run,
}: {
  roomId: string;
  /** Sheets already in the combat. */
  present: string[];
  /** Whether the search of enemies starts unfolded. */
  open: boolean;
  /** The map where their tokens can go, if there is one. */
  scene: CombatScene | undefined;
  run(action: CombatAction): Promise<boolean>;
}) {
  const c = useCombatText();
  const searchId = useId();
  const countId = useId();
  const characters = useQuery(roomCharactersQuery(roomId)).data;
  const [search, setSearch] = useState("");
  const [count, setCount] = useState("1");
  const [hidden, setHidden] = useState(false);
  const [onMap, setOnMap] = useState(true);
  const [preparing, setPreparing] = useState(false);
  // Once touched it stays as left: adding the first enemy does not fold it away.
  const [unfolded, setUnfolded] = useState<boolean>();
  const shown = unfolded ?? open;
  const bestiary = useQuery({
    ...bestiaryQuery(roomId),
    enabled: search.trim() !== "",
  }).data;

  const missing = (characters ?? []).filter(
    (x) =>
      x.access === "full" && x.status === "ready" && !present.includes(x.id),
  );
  const wanted = plain(search.trim());
  // Names that start with what was typed come first.
  const found = wanted
    ? (bestiary ?? [])
        .filter((m) => plain(m.name).includes(wanted))
        .sort(
          (a, b) =>
            Number(plain(b.name).startsWith(wanted)) -
              Number(plain(a.name).startsWith(wanted)) ||
            a.name.localeCompare(b.name, "es"),
        )
    : [];
  const many = Math.min(20, Math.max(1, Math.trunc(Number(count)) || 1));
  const prepare = preparing && scene !== undefined;

  function add(monsterId: string) {
    setUnfolded(true);
    const place = scene && { sceneId: scene.id, ...scene.center() };
    void run(
      prepare
        ? {
            type: "prepareMonsters",
            monsterId,
            count: many,
            hidden,
            place: place!,
          }
        : {
            type: "addMonsters",
            monsterId,
            count: many,
            hidden,
            ...(place && onMap ? { place } : {}),
          },
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="secondary"
        disabled={missing.length === 0}
        onClick={() =>
          void run({
            type: "addCharacters",
            characterIds: missing.map((x) => x.id).slice(0, 20),
          })
        }
      >
        {c("gm.addCharacters")}
      </Button>
      {characters && missing.length === 0 && present.length === 0 && (
        <p className="text-sm text-muted-foreground">{c("gm.noCharacters")}</p>
      )}
      <details open={shown} className="rounded-xl border border-border">
        <summary
          onClick={(e) => {
            e.preventDefault();
            setUnfolded(!shown);
          }}
          className="min-h-11 cursor-pointer px-3 py-3 text-sm font-semibold"
        >
          {c("gm.addMonsters")}
        </summary>
        <div className="flex flex-col gap-3 p-3 pt-0">
          <div className="flex gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <label htmlFor={searchId} className="text-sm font-medium">
                {c("gm.search")}
              </label>
              <input
                id={searchId}
                type="search"
                autoComplete="off"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="flex w-20 flex-col gap-1">
              <label htmlFor={countId} className="text-sm font-medium">
                {c("gm.count")}
              </label>
              <input
                id={countId}
                type="number"
                inputMode="numeric"
                min={1}
                max={20}
                value={count}
                onChange={(e) => setCount(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5"
              checked={hidden}
              onChange={(e) => setHidden(e.target.checked)}
            />
            {c("gm.hiddenNew")}
          </label>
          {scene && (
            <div className="flex flex-col">
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={preparing}
                  onChange={(e) => {
                    setPreparing(e.target.checked);
                    // An ambush left ready is out of sight unless said otherwise.
                    // In a dungeon the fog already covers what is not discovered.
                    setHidden(e.target.checked && !scene.dungeon);
                  }}
                />
                {c("gm.prepare")}
              </label>
              {preparing ? (
                <p className="text-sm text-muted-foreground">
                  {c(
                    scene.dungeon ? "gm.prepareHelpDungeon" : "gm.prepareHelp",
                  )}
                </p>
              ) : (
                <>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-5"
                      checked={onMap}
                      onChange={(e) => setOnMap(e.target.checked)}
                    />
                    {c("gm.place")}
                  </label>
                  {onMap && (
                    <p className="text-sm text-muted-foreground">
                      {c("gm.placeHelp")}
                    </p>
                  )}
                </>
              )}
            </div>
          )}
          {!wanted ? (
            <p className="text-sm text-muted-foreground">
              {c("gm.searchHint")}
            </p>
          ) : bestiary && found.length === 0 ? (
            <p role="status" className="text-sm">
              {c("gm.noResults")}
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {found.slice(0, SHOWN).map((m) => (
                <li key={m.id} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{m.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {c("gm.result", {
                        challenge: m.challenge,
                        hp: m.hitPoints,
                        ac: m.armorClass,
                      })}
                    </span>
                  </span>
                  <Button
                    variant="secondary"
                    aria-label={c(prepare ? "gm.prepareOf" : "gm.addOf", {
                      name: m.name,
                    })}
                    onClick={() => add(m.id)}
                  >
                    {c(prepare ? "gm.prepareOne" : "gm.add")}
                  </Button>
                </li>
              ))}
              {found.length > SHOWN && (
                <li className="text-sm text-muted-foreground">
                  {c("gm.more", { count: found.length - SHOWN })}
                </li>
              )}
            </ul>
          )}
        </div>
      </details>
    </div>
  );
}
