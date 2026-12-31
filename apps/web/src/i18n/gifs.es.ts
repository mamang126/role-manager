/** Texts of the GIFs of the board. Their own namespace: see `tokens.ts`. */
export const gifsEs = {
  title: "GIF",
  help: "Busca un GIF y tócalo para ponerlo en el centro de lo que ves. Con «Seleccionar» puedes arrastrarlo.",
  search: "Buscar en GIPHY",
  find: "Buscar",
  trending: "Ver los populares",
  searching: "Buscando…",
  none: "No hay resultados.",
  add: "Poner en el tablero: {{title}}",
  untitled: "GIF sin título",
  bigger: "Más grande",
  smaller: "Más pequeño",
  errors: {
    limit:
      "Se han agotado las búsquedas de esta hora. Prueba dentro de un rato.",
    key: "GIPHY no acepta la clave de esta instalación.",
    network: "No se ha podido hablar con GIPHY. Hace falta Internet.",
  },
} as const;
