import { Button } from "@role-manager/ui";
import { Minus, Plus, Undo2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { inputClass } from "../../components/Field";
import { useSheetText } from "../../i18n/sheetView";
import { Term } from "../manual/TermPanel";
import type { FullCharacter } from "./api";
import {
  parseAmount,
  previewDamage,
  previewHeal,
  type HealthPreview,
} from "./sheetLogic";
import { DialogHeading, SheetDialog } from "./sheetParts";
import { SHEET_TERMS } from "./terms";
import type { Play } from "./usePlay";

const QUICK = [1, 5, 10] as const;

/** Damage, healing, temporary hit points, rests and undo, opened from the health bar. */
export function HealthDialog({
  character,
  play,
  onClose,
}: {
  character: FullCharacter;
  play: Play;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const s = useSheetText();
  const [text, setText] = useState("1");
  const [critical, setCritical] = useState(false);
  const [spend, setSpend] = useState(false);
  const state = character.data.state!;
  const hp = {
    max: character.sheet.hitPoints.total,
    damage: state.damage,
    tempHp: state.tempHp,
  };
  const current = Math.max(0, hp.max - hp.damage);
  const amount = parseAmount(text);
  const canSpendDie = state.hitDiceUsed < 1;

  const said = (p: HealthPreview) =>
    s(
      (
        {
          left: "afterDamage",
          leftWithTemp: "afterDamageTemp",
          down: "afterDamageDown",
          atZero: "afterDamageAtZero",
          up: "afterHeal",
          full: "afterHealFull",
        } as const
      )[p.kind],
      { n: p.current, temp: p.temp },
    );

  const apply = (type: "damage" | "heal" | "tempHp") =>
    void play.run(
      type === "damage" && current === 0 && critical
        ? { type, amount, critical }
        : { type, amount },
    );

  const set = (n: number) => setText(String(Math.min(999, Math.max(1, n))));

  return (
    <SheetDialog
      label={s("healthTitle", { name: character.data.name })}
      onClose={onClose}
    >
      {(close) => (
        <div className="flex flex-col gap-4">
          <DialogHeading
            title={s("healthTitle", { name: character.data.name })}
            onClose={close}
          >
            <Button
              variant="ghost"
              size="sm"
              aria-label={t("characters.play.undo")}
              disabled={play.busy || !character.canUndo}
              onClick={() => void play.undo()}
            >
              <Undo2 aria-hidden="true" className="size-4" />
              {s("undoShort")}
            </Button>
          </DialogHeading>

          <p role="status" className="text-center text-lg font-bold">
            {t("characters.play.current", { current, max: hp.max })}
            {state.tempHp > 0 && (
              <span className="font-normal">
                {" · "}
                {t("characters.play.temp", { n: state.tempHp })}
              </span>
            )}
          </p>

          <div className="flex items-center justify-center gap-4">
            <Button
              variant="outline"
              aria-label={s("amountLess")}
              className="size-11 rounded-full p-0"
              disabled={amount <= 1}
              onClick={() => set(amount - 1)}
            >
              <Minus aria-hidden="true" className="size-5" />
            </Button>
            <label className="flex flex-col items-center text-sm font-medium">
              <span className="sr-only">{s("amount")}</span>
              <input
                className={`${inputClass} w-24 text-center text-3xl font-bold`}
                type="number"
                inputMode="numeric"
                min={1}
                max={999}
                aria-label={s("amount")}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
            <Button
              variant="outline"
              aria-label={s("amountMore")}
              className="size-11 rounded-full p-0"
              disabled={amount >= 999}
              onClick={() => set(amount + 1)}
            >
              <Plus aria-hidden="true" className="size-5" />
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {QUICK.map((n) => (
              <Button
                key={n}
                variant="outline"
                className="h-11"
                aria-pressed={amount === n}
                aria-label={s("quickAmount", { n })}
                onClick={() => set(n)}
              >
                {n}
              </Button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button
              className="h-auto min-h-14 flex-col gap-0 bg-danger py-2 text-background hover:bg-danger/90"
              disabled={play.busy || amount === 0}
              onClick={() => apply("damage")}
            >
              <span>{s("damage")}</span>
              <span className="text-xs font-normal">
                {said(previewDamage(hp, amount))}
              </span>
            </Button>
            <Button
              className="h-auto min-h-14 flex-col gap-0 bg-success py-2 text-background hover:bg-success/90"
              disabled={play.busy || amount === 0}
              onClick={() => apply("heal")}
            >
              <span>{s("heal")}</span>
              <span className="text-xs font-normal">
                {said(previewHeal(hp, amount))}
              </span>
            </Button>
          </div>
          {current === 0 && (
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-5"
                checked={critical}
                onChange={(e) => setCritical(e.target.checked)}
              />
              {s("critical")}
            </label>
          )}
          <Button
            variant="outline"
            className="h-auto min-h-11 flex-col gap-0 py-2"
            disabled={play.busy}
            onClick={() => apply("tempHp")}
          >
            <span>{s("giveTemp", { n: amount })}</span>
            <span className="text-xs font-normal">
              {state.tempHp > 0
                ? s("giveTempReplace", { old: state.tempHp })
                : s("giveTempFirst")}
            </span>
          </Button>
          <p className="text-center text-xs">
            <Term entry={SHEET_TERMS.tempHp!}>
              {t("characters.play.tempHelp")}
            </Term>
          </p>

          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <div className="flex flex-col gap-2">
              <h3 className="font-semibold">
                <Term entry={SHEET_TERMS.shortRest!}>{s("restTitle")}</Term>
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  className="h-11"
                  disabled={play.busy || current === 0}
                  onClick={async () => {
                    await play.run({
                      type: "rest",
                      kind: "short",
                      spendHitDie: spend && canSpendDie,
                    });
                    setSpend(false);
                  }}
                >
                  {t("characters.play.shortRest")}
                </Button>
                <Button
                  variant="outline"
                  className="h-11"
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
            </div>
            {canSpendDie && (
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={spend}
                  onChange={(e) => setSpend(e.target.checked)}
                />
                {t("characters.play.spendHitDie", {
                  die: character.sheet.hitDie,
                })}
              </label>
            )}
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
        </div>
      )}
    </SheetDialog>
  );
}
