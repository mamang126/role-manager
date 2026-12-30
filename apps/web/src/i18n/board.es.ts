/** Texts of the board (F4-6). */
export const boardEs = {
  title: "Tablero",
  displayTitle: "Pantalla de la mesa",
  backToRoom: "Volver a la sala",
  status: {
    label: "Conexión",
    connecting: "Conectando…",
    connected: "Conectado",
    reconnecting: "Reconectando…",
    offline: "Sin conexión",
    denied: "Sin acceso a este tablero",
  },
  deniedHelp:
    "Ya no tienes permiso para ver este tablero. Vuelve a entrar o pide al máster que te invite de nuevo.",
  empty: "Todavía no hay ninguna escena en el tablero.",
  waiting: "Esperando a que el máster ponga una escena en la mesa.",
  noRoom: "Falta la sala de este tablero.",
  canvasLabel: "Tablero de juego: {{tokens}} fichas y {{drawings}} dibujos.",
  tokensList: "Fichas del tablero",
  hiddenToken: "{{name}} (oculta)",
  view: {
    label: "Vista del tablero",
    zoomIn: "Acercar",
    zoomOut: "Alejar",
    fit: "Ajustar a la pantalla",
    help: "Zoom con la rueda del ratón o con dos dedos. Para mover el mapa, arrastra con el botón central o con la barra espaciadora pulsada, o usa dos dedos. También puedes usar los botones, o las flechas y + y - con el tablero enfocado.",
  },
} as const;
