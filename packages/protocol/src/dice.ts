/**
 * Colours a player can give their dice. The number reads on each at 4.5:1 or more, in white
 * or in black.
 */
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
export const DICE_COLOR_NAMES = Object.keys(DICE_COLORS) as DiceColor[];
