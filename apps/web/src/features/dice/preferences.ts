import { useSyncExternalStore } from "react";

/*
 * How this device shows the dice. Kept in the browser: it is a matter of the screen in the
 * hand, not of the account.
 */

/** Colours whose number reads at 4.5:1 or more, in white or in black. */
export const DICE_COLORS = {
  blue: "#1d4ed8",
  red: "#b91c1c",
  green: "#166534",
  purple: "#6b21a8",
  orange: "#f59e0b",
  yellow: "#fde047",
  black: "#111827",
  white: "#f9fafb",
} as const;
export type DiceColor = keyof typeof DICE_COLORS;

export interface DicePreferences {
  color: DiceColor;
  sound: boolean;
  vibration: boolean;
  animation: boolean;
  threeD: boolean;
}

export const DEFAULT_PREFERENCES: DicePreferences = {
  color: "blue",
  sound: true,
  vibration: true,
  animation: true,
  threeD: true,
};

const KEY = "role-manager.dice";

export function parsePreferences(raw: string | null): DicePreferences {
  const result = { ...DEFAULT_PREFERENCES };
  let stored: unknown;
  try {
    stored = JSON.parse(raw ?? "");
  } catch {
    return result;
  }
  if (typeof stored !== "object" || stored === null) return result;
  const values = stored as Partial<Record<keyof DicePreferences, unknown>>;
  if (
    typeof values.color === "string" &&
    Object.hasOwn(DICE_COLORS, values.color)
  ) {
    result.color = values.color as DiceColor;
  }
  for (const key of ["sound", "vibration", "animation", "threeD"] as const) {
    if (typeof values[key] === "boolean") result[key] = values[key];
  }
  return result;
}

const listeners = new Set<() => void>();
let cached: DicePreferences | undefined;

const read = () => {
  cached ??= parsePreferences(globalThis.localStorage?.getItem(KEY) ?? null);
  return cached;
};

export function setDicePreferences(change: Partial<DicePreferences>) {
  cached = { ...read(), ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(cached));
  } catch {
    // Private browsing: the choice lasts until the page is closed.
  }
  for (const listener of listeners) listener();
}

export function useDicePreferences(): DicePreferences {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, read);
}
