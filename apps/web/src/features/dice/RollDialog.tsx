import { DICE_COLORS } from "@role-manager/protocol";
import type { RollCheck } from "@role-manager/system-dnd5e";
import { Button } from "@role-manager/ui";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { useTranslation } from "react-i18next";
import { inputClass } from "../../components/Field";
import { useSheetText } from "../../i18n/sheetView";
import { errorText } from "../../lib/errors";
import { newRequestId, sendRoll, type Roll, type RollMode } from "./api";
import { DiceSettings } from "./DiceSettings";
import { useDicePreferences } from "./preferences";
import { RollBreakdown } from "./RollBreakdown";
import { DiceStage } from "./DiceStage";
import { playNatural, playRattle, stopSounds, unlockSound } from "./sound";

export interface RollTarget {
  check: RollCheck;
  /** Shown as the title: «Sigilo», «Daño de maza». */
  title: string;
  /** What is about to be thrown, as the sheet knows it: `1d20 +5`. */
  dice: string;
  /** A two-handed die the weapon also has. */
  versatile?: boolean;
  /** The sheet says this one is made with disadvantage. */
  disadvantage?: boolean;
  /** Damage of a spell or a feature: a critical hit doubles its dice. */
  critical?: boolean;
  /** Where the number comes from; offered inside the dialog («¿De dónde sale?»). */
  details?: React.ReactNode;
}

interface Roller {
  open(target: RollTarget): void;
}
const RollerContext = createContext<Roller | undefined>(undefined);
export const useRoller = () => useContext(RollerContext);

/** Wrap a sheet: its dice buttons open the throw of `characterId`. */
export function RollProvider({
  characterId,
  canHide,
  children,
}: {
  characterId: string;
  /** The game master may throw without the players knowing. */
  canHide: boolean;
  children: React.ReactNode;
}) {
  const [target, setTarget] = useState<RollTarget>();
  return (
    <RollerContext.Provider value={{ open: setTarget }}>
      {children}
      {target && (
        <RollDialog
          characterId={characterId}
          canHide={canHide}
          target={target}
          onClose={() => setTarget(undefined)}
        />
      )}
    </RollerContext.Provider>
  );
}

/** Prepare, throw (swipe up or press the button), watch, read the sum. */
function RollDialog({
  characterId,
  canHide,
  target,
  onClose,
}: {
  characterId: string;
  canHide: boolean;
  target: RollTarget;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const s = useSheetText();
  const preferences = useDicePreferences();
  const color = DICE_COLORS[preferences.color];
  const dialog = useRef<HTMLDialogElement>(null);
  const throwButton = useRef<HTMLButtonElement>(null);
  const [mode, setMode] = useState<RollMode>(
    target.disadvantage ? "disadvantage" : "normal",
  );
  const [critical, setCritical] = useState(false);
  const [twoHanded, setTwoHanded] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [roll, setRoll] = useState<Roll>();
  const [settled, setSettled] = useState(false);
  const [skip, setSkip] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const request = useRef<string>(undefined);
  const swipe = useRef<number>(undefined);
  const [strength, setStrength] = useState(1);
  const isDamage = target.check.kind === "damage";
  // Neither of these has a d20, so there is no advantage to choose.
  const isEffect = target.check.kind === "effect";

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    // `showModal` focuses the first button; the one to throw is what is wanted.
    throwButton.current?.focus();
  }, []);
  const close = () => dialog.current?.close();
  useEffect(() => stopSounds, []);

  function onSettled() {
    setSettled(true);
    if (!roll) return;
    if (preferences.sound) {
      stopSounds();
      if (roll.natural === 20 || roll.natural === 1) playNatural(roll.natural);
    }
    if (preferences.vibration) {
      navigator.vibrate?.(roll.natural === 20 ? [60, 40, 60, 40, 120] : 40);
    }
  }

  async function throwDice(force = 1) {
    if (busy) return;
    setStrength(force);
    setBusy(true);
    setError(undefined);
    // Now, while this still counts as answering the tap.
    if (preferences.sound) unlockSound();
    request.current ??= newRequestId();
    const check: RollCheck =
      target.check.kind === "effect"
        ? { ...target.check, ...(critical ? { critical } : {}) }
        : target.check.kind === "damage"
          ? {
              ...target.check,
              ...(critical ? { critical } : {}),
              ...(twoHanded ? { twoHanded } : {}),
            }
          : target.check;
    const result = await sendRoll(
      {
        characterId,
        check,
        mode,
        hidden: canHide && hidden,
        color: preferences.color,
      },
      request.current,
    );
    setBusy(false);
    if (result.error !== "network") request.current = undefined;
    if (!result.ok || !result.data) {
      setError(errorText(t, result));
      return;
    }
    setSettled(false);
    setSkip(!preferences.animation);
    setRoll(result.data);
    const thrown = result.data.terms.flatMap((term) =>
      term.kind === "dice" ? term.dice : [],
    );
    if (preferences.sound && preferences.animation) playRattle(thrown.length);
  }

  // Stable between renders, or the stage would start the throw again.
  const dice = useMemo(
    () => roll?.terms.flatMap((t) => (t.kind === "dice" ? t.dice : [])),
    [roll],
  );
  const prepared = !roll || settled;

  const onPointerUp = (e: PointerEvent) => {
    const start = swipe.current;
    swipe.current = undefined;
    if (start === undefined) return;
    const distance = start - e.clientY;
    // A longer swipe throws harder.
    if (distance > 40 && prepared) {
      void throwDice(Math.min(1.5, 0.8 + distance / 400));
    }
    // A tap while they roll stops them.
    else if (roll && !settled) setSkip(true);
  };

  return (
    <dialog
      ref={dialog}
      aria-label={t("dice.rollOf", { what: target.title })}
      onClose={onClose}
      className="m-0 mt-auto max-h-[90vh] w-full max-w-none overflow-y-auto rounded-t-lg border border-border bg-background p-4 text-base text-foreground shadow-lg backdrop:bg-black/60 sm:m-auto sm:max-w-md sm:rounded-lg"
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-xl font-bold">{target.title}</h2>
          <Button variant="outline" size="sm" onClick={close}>
            {t("manual.panel.close")}
          </Button>
        </div>

        <div
          className="flex min-h-40 touch-none select-none flex-col items-center justify-center rounded-md border border-dashed border-border p-3"
          onPointerDown={(e) => {
            swipe.current = e.clientY;
          }}
          onPointerUp={onPointerUp}
          data-testid="dice-stage"
        >
          {roll && dice && dice.length > 0 ? (
            <DiceStage
              dice={dice}
              seed={roll.seed}
              color={color}
              skip={skip}
              strength={strength}
              onSettled={onSettled}
            />
          ) : (
            <p className="text-2xl font-bold">{target.dice}</p>
          )}
          {!roll && (
            <p className="text-sm text-muted-foreground">{t("dice.swipe")}</p>
          )}
        </div>

        {target.details && (
          <details className="rounded-md bg-secondary px-3 py-1 text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium">
              {s("fromWhere")}
            </summary>
            <div className="pb-2">{target.details}</div>
          </details>
        )}

        <div role="status" aria-live="polite" className="flex flex-col gap-1">
          {roll && (settled || !dice?.length) && (
            <>
              <p className="text-center text-4xl font-bold">{roll.total}</p>
              {roll.natural === 20 && (
                <p className="animate-pulse text-center font-bold text-primary">
                  {t("dice.natural20")}
                </p>
              )}
              {roll.natural === 1 && (
                <p className="animate-pulse text-center font-bold text-danger">
                  {t("dice.natural1")}
                </p>
              )}
              <RollBreakdown roll={roll} />
            </>
          )}
        </div>

        {isDamage || isEffect ? (
          <div className="flex flex-col gap-1">
            {(isDamage || target.critical) && (
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={critical}
                  onChange={(e) => {
                    request.current = undefined;
                    setCritical(e.target.checked);
                  }}
                />
                {t("dice.critical")}
              </label>
            )}
            {target.versatile && (
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={twoHanded}
                  onChange={(e) => {
                    request.current = undefined;
                    setTwoHanded(e.target.checked);
                  }}
                />
                {t("dice.twoHanded")}
              </label>
            )}
          </div>
        ) : (
          <label className="flex flex-col gap-1 text-sm font-medium">
            {t("dice.mode")}
            <select
              className={inputClass}
              value={mode}
              onChange={(e) => {
                request.current = undefined;
                setMode(e.target.value as RollMode);
              }}
            >
              <option value="normal">{t("dice.modes.normal")}</option>
              <option value="advantage">{t("dice.modes.advantage")}</option>
              <option value="disadvantage">
                {t("dice.modes.disadvantage")}
              </option>
            </select>
          </label>
        )}
        {canHide && (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5"
              checked={hidden}
              onChange={(e) => {
                request.current = undefined;
                setHidden(e.target.checked);
              }}
            />
            {t("dice.hidden")}
          </label>
        )}
        <DiceSettings />
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {roll && !settled && dice?.length ? (
          <Button variant="outline" onClick={() => setSkip(true)}>
            {t("dice.skip")}
          </Button>
        ) : (
          <Button
            ref={throwButton}
            disabled={busy}
            onClick={() => void throwDice()}
          >
            {roll ? t("dice.again") : t("dice.throw")}
          </Button>
        )}
      </div>
    </dialog>
  );
}
