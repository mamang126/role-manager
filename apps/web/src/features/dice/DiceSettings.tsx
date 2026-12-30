import { DICE_COLOR_NAMES, DICE_COLORS } from "@role-manager/protocol";
import { useTranslation } from "react-i18next";
import { setDicePreferences, useDicePreferences } from "./preferences";

const SWITCHES = ["animation", "threeD", "sound", "vibration"] as const;

/** Colour, sound, vibration and animation of the dice, kept on this device. */
export function DiceSettings() {
  const { t } = useTranslation();
  const preferences = useDicePreferences();
  return (
    <details className="text-sm">
      <summary className="flex min-h-11 cursor-pointer items-center font-medium">
        {t("dice.settings.title")}
      </summary>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-1">{t("dice.settings.color")}</legend>
        {DICE_COLOR_NAMES.map((name) => (
          <label key={name} className="flex min-h-11 items-center gap-1">
            <input
              type="radio"
              name="dice-color"
              className="size-5"
              checked={preferences.color === name}
              onChange={() => setDicePreferences({ color: name })}
            />
            <span
              aria-hidden="true"
              className="size-5 rounded-full border border-border"
              style={{ backgroundColor: DICE_COLORS[name] }}
            />
            {t(`dice.settings.colors.${name}`)}
          </label>
        ))}
      </fieldset>
      {SWITCHES.map((key) => (
        <label key={key} className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            className="size-5"
            checked={preferences[key]}
            onChange={(e) => setDicePreferences({ [key]: e.target.checked })}
          />
          {t(`dice.settings.${key}`)}
        </label>
      ))}
    </details>
  );
}
