// Texts of the F0-8 laboratory pages (/lab/board, /lab/display). Dev only, but they are plain Spanish text.
export const labEs = {
  socket: {
    connecting: "Conectando…",
    open: "Conectado",
    closed: "Sin conexión, reintentando…",
  },
  board: {
    title: "Laboratorio: tablero",
    hint: "Arrastra las fichas. Zoom: dos dedos o rueda del ratón.",
    fps: "{{value}} FPS",
  },
  display: {
    title: "Laboratorio: pantalla",
    waiting: "Esperando movimientos del tablero.",
    received: "Movimientos recibidos: {{count}}",
    latencyLast: "Retraso del último movimiento: {{value}} ms",
    latencyAvg: "Retraso medio (últimos 50): {{value}} ms",
    rtt: "Ida y vuelta mínima (RTT): {{value}} ms",
    rttUnknown: "Ida y vuelta: sin medir todavía",
    method:
      "Cómo se mide: el servidor sella cada movimiento con su hora. La pantalla estima la diferencia de relojes con pings de ida y vuelta (error máximo: la mitad del RTT). No incluye el tramo tablet → servidor.",
  },
} as const;
