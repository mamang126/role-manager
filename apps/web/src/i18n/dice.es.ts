/** Texts of the dice. */
export const diceEs = {
  history: "Tiradas de la sala",
  empty: "Todavía no se ha tirado nada.",
  formula: "Tirada libre (por ejemplo, 2d6+3)",
  badFormula:
    "No se entiende la tirada. Usa d4, d6, d8, d10, d12, d20 o d100, con sumas y restas.",
  mode: "Ventaja o desventaja",
  modes: {
    normal: "Normal",
    advantage: "Con ventaja",
    disadvantage: "Con desventaja",
  },
  hidden: "Tirada oculta: solo la ves tú",
  onlyYou: "oculta",
  wasRevealed: "oculta, ya revelada",
  reveal: "Revelar a la mesa",
  roll: "Tirar",
  discarded: "descartado",
  kinds: {
    ability: "Prueba de característica",
    save: "Tirada de salvación",
    skill: "Prueba de habilidad",
    initiative: "Iniciativa",
    attack: "Ataque",
    damage: "Daño",
    spellAttack: "Ataque de conjuro",
    deathSave: "Salvación contra muerte",
  },
} as const;
