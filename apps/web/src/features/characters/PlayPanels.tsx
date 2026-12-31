import type { CharacterState } from "@role-manager/system-dnd5e";
import { Button } from "@role-manager/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { inputClass } from "../../components/Field";
import { DiceButton } from "../dice/DiceButton";
import { allEntriesQuery } from "../manual/api";
import { Term } from "../manual/TermPanel";
import { roomsQuery } from "../rooms/api";
import type { FullCharacter } from "./api";
import { useNames } from "./labels";
import { SHEET_TERMS } from "./terms";
import type { Play } from "./usePlay";

const COINS = ["cp", "sp", "ep", "gp", "pp"] as const;

function Heading({ term, children }: { term: string; children: string }) {
  const entry = SHEET_TERMS[term];
  return (
    <h3 className="font-semibold">
      {entry ? <Term entry={entry}>{children}</Term> : children}
    </h3>
  );
}

/** Damage, healing, temporary hit points, death saves, rests and undo. */
export function HealthPanel({
  character,
  play,
}: {
  character: FullCharacter;
  play: Play;
}) {
  const { t } = useTranslation();
  const [amount, setAmount] = useState("");
  const [critical, setCritical] = useState(false);
  const [spend, setSpend] = useState(false);
  const state = character.data.state!;
  const max = character.sheet.hitPoints.total;
  const current = Math.max(0, max - state.damage);
  const value = Math.floor(Number(amount));
  const valid = amount !== "" && value >= 0 && value <= 999;
  const { successes, failures } = state.deathSaves;

  const apply = async (type: "damage" | "heal" | "tempHp") => {
    await play.run(
      type === "damage" && current === 0 && critical
        ? { type, amount: value, critical }
        : { type, amount: value },
    );
    setAmount("");
  };

  return (
    <section
      aria-label={t("characters.play.health")}
      className="flex flex-col gap-3 rounded-md border border-border p-3"
    >
      <p role="status" className="text-lg font-bold">
        <span aria-hidden="true">❤️ </span>
        {t("characters.play.current", { current, max })}
        {state.tempHp > 0 && (
          <span className="font-normal">
            {" "}
            · {t("characters.play.temp", { n: state.tempHp })}
          </span>
        )}
      </p>
      <label className="flex flex-col gap-1 text-sm font-medium">
        {t("characters.play.amount")}
        <input
          className={inputClass}
          type="number"
          inputMode="numeric"
          min={0}
          max={999}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>
      <div className="grid grid-cols-3 gap-2">
        <Button
          disabled={play.busy || !valid || value === 0}
          onClick={() => void apply("damage")}
        >
          {t("characters.play.damage")}
        </Button>
        <Button
          variant="outline"
          disabled={play.busy || !valid || value === 0}
          onClick={() => void apply("heal")}
        >
          {t("characters.play.heal")}
        </Button>
        <Button
          variant="outline"
          disabled={play.busy || !valid}
          onClick={() => void apply("tempHp")}
        >
          {t("characters.play.tempHp")}
        </Button>
      </div>
      <p className="text-xs">
        <Term entry={SHEET_TERMS.tempHp!}>{t("characters.play.tempHelp")}</Term>
      </p>

      {current === 0 && (
        <div className="flex flex-col gap-2 rounded-md border border-danger p-3">
          <p role="alert" className="font-semibold">
            <Term entry={SHEET_TERMS.zeroHp!}>
              {failures >= 3
                ? t("characters.play.dead")
                : successes >= 3
                  ? t("characters.play.stable")
                  : t("characters.play.down")}
            </Term>
          </p>
          <div className="flex items-center gap-2">
            <Heading term="deathSaves">
              {t("characters.play.deathSaves")}
            </Heading>
            <DiceButton
              check={{ kind: "deathSave" }}
              title={t("dice.kinds.deathSave")}
              dice="1d20"
            />
          </div>
          {(["success", "failure"] as const).map((result) => {
            const n = result === "success" ? successes : failures;
            const name = t(`characters.play.${result}`);
            return (
              <div key={result} className="flex items-center gap-3">
                <span className="w-20">{name}</span>
                <span className="w-8 tabular-nums">{n} / 3</span>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={t("characters.play.less", { name })}
                  disabled={play.busy || n === 0}
                  onClick={() =>
                    void play.run({ type: "deathSave", result, delta: -1 })
                  }
                >
                  −
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={t("characters.play.more", { name })}
                  disabled={play.busy || n === 3}
                  onClick={() =>
                    void play.run({ type: "deathSave", result, delta: 1 })
                  }
                >
                  +
                </Button>
              </div>
            );
          })}
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5"
              checked={critical}
              onChange={(e) => setCritical(e.target.checked)}
            />
            {t("characters.play.critical")}
          </label>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Heading term="shortRest">{t("characters.play.rest")}</Heading>
        {state.hitDiceUsed < 1 && (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5"
              checked={spend}
              onChange={(e) => setSpend(e.target.checked)}
            />
            {t("characters.play.spendHitDie", { die: character.sheet.hitDie })}
          </label>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            disabled={play.busy || current === 0}
            onClick={async () => {
              await play.run({
                type: "rest",
                kind: "short",
                spendHitDie: spend && state.hitDiceUsed < 1,
              });
              setSpend(false);
            }}
          >
            {t("characters.play.shortRest")}
          </Button>
          <Button
            variant="outline"
            disabled={play.busy || current === 0}
            onClick={() => {
              if (window.confirm(t("characters.play.confirmLongRest"))) {
                void play.run({ type: "rest", kind: "long" });
              }
            }}
          >
            {t("characters.play.longRest")}
          </Button>
        </div>
        {play.hitDieRoll !== undefined && (
          <p role="status">
            {t("characters.play.hitDieRoll", { n: play.hitDieRoll })}
          </p>
        )}
      </div>

      {play.error && (
        <p role="alert" className="text-sm text-danger">
          {play.error}
        </p>
      )}
      <Button
        variant="ghost"
        disabled={play.busy || !character.canUndo}
        onClick={() => void play.undo()}
      >
        {t("characters.play.undo")}
      </Button>
    </section>
  );
}

/** Conditions, exhaustion and heroic inspiration. */
export function ConditionsPanel({
  state,
  play,
}: {
  state: CharacterState;
  play: Play;
}) {
  const { t } = useTranslation();
  const entries = useQuery(allEntriesQuery).data?.data;
  const conditions =
    entries?.filter((e) => e.type === "condition" && e.id !== "exhaustion") ??
    [];
  return (
    <div className="flex flex-col gap-3">
      <label className="flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          className="size-5"
          checked={state.inspiration}
          disabled={play.busy}
          onChange={(e) =>
            void play.run({ type: "inspiration", value: e.target.checked })
          }
        />
        {t("characters.play.inspiration")}
      </label>
      <p className="text-sm">
        <Term entry={SHEET_TERMS.inspiration!}>
          {t("characters.play.inspirationHelp")}
        </Term>
      </p>
      <ul className="grid grid-cols-2 gap-x-3">
        {conditions.map((c) => (
          <li key={c.id} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5 shrink-0"
              aria-label={c.name}
              checked={state.conditions.includes(c.id)}
              disabled={play.busy}
              onChange={(e) =>
                void play.run({
                  type: "condition",
                  id: c.id,
                  on: e.target.checked,
                })
              }
            />
            <Term entry={`condition/${c.id}`}>{c.name}</Term>
          </li>
        ))}
      </ul>
      <label className="flex flex-col gap-1 text-sm font-medium">
        {t("characters.play.exhaustion")}
        <select
          className={inputClass}
          value={state.exhaustion}
          disabled={play.busy}
          onChange={(e) =>
            void play.run({
              type: "exhaustion",
              level: Number(e.target.value),
            })
          }
        >
          {[0, 1, 2, 3, 4, 5, 6].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <p className="text-sm">
        <Term entry="condition/exhaustion">
          {t("characters.play.exhaustionHelp")}
        </Term>
      </p>
    </div>
  );
}

/** «Use» and «recover» for a limited thing. */
export function Uses({
  name,
  left,
  max,
  busy,
  onDelta,
}: {
  name: string;
  left: number;
  max: number;
  busy: boolean;
  onDelta: (delta: 1 | -1) => void;
}) {
  const { t } = useTranslation();
  return (
    <span className="flex gap-2">
      <Button
        variant="outline"
        size="sm"
        aria-label={t("characters.play.useOf", { name })}
        disabled={busy || left === 0}
        onClick={() => onDelta(1)}
      >
        {t("characters.play.use")}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        aria-label={t("characters.play.recoverOf", { name })}
        disabled={busy || left === max}
        onClick={() => onDelta(-1)}
      >
        {t("characters.play.recover")}
      </Button>
    </span>
  );
}

export function InventoryPanel({
  state,
  play,
}: {
  state: CharacterState;
  play: Play;
}) {
  const { t } = useTranslation();
  const names = useNames();
  const entries = useQuery(allEntriesQuery).data?.data;
  const [picked, setPicked] = useState("");
  const [custom, setCustom] = useState("");
  const equipment =
    entries
      ?.filter((e) => e.type === "equipment")
      .sort((a, b) => a.name.localeCompare(b.name)) ?? [];

  const add = async () => {
    await play.run(
      custom.trim()
        ? { type: "addItem", name: custom.trim(), quantity: 1 }
        : { type: "addItem", id: picked, quantity: 1 },
    );
    setPicked("");
    setCustom("");
  };

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {state.inventory.map((item) => {
          const name = names.item(item);
          return (
            <li
              key={item.key}
              className="flex flex-col gap-1 border-t border-border pt-2"
            >
              <span>
                {item.quantity} ×{" "}
                {item.id ? (
                  <Term entry={`equipment/${item.id}`}>{name}</Term>
                ) : (
                  name
                )}
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={t("characters.play.less", { name })}
                  disabled={play.busy || item.quantity === 0}
                  onClick={() =>
                    void play.run({
                      type: "item",
                      key: item.key,
                      quantity: item.quantity - 1,
                    })
                  }
                >
                  −
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={t("characters.play.more", { name })}
                  disabled={play.busy}
                  onClick={() =>
                    void play.run({
                      type: "item",
                      key: item.key,
                      quantity: item.quantity + 1,
                    })
                  }
                >
                  +
                </Button>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-5"
                    checked={item.equipped}
                    disabled={play.busy}
                    onChange={(e) =>
                      void play.run({
                        type: "item",
                        key: item.key,
                        equipped: e.target.checked,
                      })
                    }
                  />
                  {t("characters.play.equipped")}
                  <span className="sr-only"> {name}</span>
                </label>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t("characters.play.remove", { name })}
                  disabled={play.busy}
                  onClick={() =>
                    void play.run({ type: "removeItem", key: item.key })
                  }
                >
                  {t("characters.delete")}
                </Button>
              </span>
            </li>
          );
        })}
      </ul>

      <fieldset className="flex flex-col gap-2">
        <legend className="font-semibold">{t("characters.play.add")}</legend>
        <label className="flex flex-col gap-1 text-sm">
          {t("characters.play.fromManual")}
          <select
            className={inputClass}
            value={picked}
            onChange={(e) => setPicked(e.target.value)}
          >
            <option value="">—</option>
            {equipment.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("characters.play.custom")}
          <input
            className={inputClass}
            maxLength={80}
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
          />
        </label>
        <Button
          variant="outline"
          disabled={play.busy || (!picked && !custom.trim())}
          onClick={() => void add()}
        >
          {t("characters.play.addButton")}
        </Button>
      </fieldset>

      <fieldset className="grid grid-cols-3 gap-2">
        <legend className="font-semibold">{t("characters.play.coins")}</legend>
        {COINS.map((coin) => (
          <label key={coin} className="flex flex-col gap-1 text-sm">
            {t(`manual.coins.${coin}`)}
            <input
              // Remounted when the stored amount changes (undo, another device).
              key={state.coins[coin] ?? 0}
              className={inputClass}
              type="number"
              inputMode="numeric"
              min={0}
              defaultValue={state.coins[coin] ?? 0}
              onBlur={(e) => {
                const amount = Math.max(0, Math.floor(Number(e.target.value)));
                if (amount !== (state.coins[coin] ?? 0)) {
                  void play.run({ type: "coins", coin, amount });
                }
              }}
            />
          </label>
        ))}
      </fieldset>
    </div>
  );
}

/** The room the character plays in (D-58: one at most). */
export function RoomPicker({
  character,
  play,
}: {
  character: FullCharacter;
  play: Play;
}) {
  const { t } = useTranslation();
  const rooms = useQuery(roomsQuery).data ?? [];
  if (!character.isOwner) return null;
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      {t("characters.play.room")}
      <select
        className={inputClass}
        value={character.roomId ?? ""}
        disabled={play.busy}
        onChange={(e) => void play.move(e.target.value || null)}
      >
        <option value="">{t("characters.play.noRoom")}</option>
        {rooms
          .filter((r) => !r.archived || r.id === character.roomId)
          .map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
      </select>
    </label>
  );
}
