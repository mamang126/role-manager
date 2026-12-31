/** Texts of the drawing panel of the board (F4-9). Its own namespace, like the tokens panel's, to keep the main key tree small. */
export const boardDrawingEs = {
  title: "Dibujo",
  help: "Elige una herramienta y dibuja sobre el tablero. Con una herramienta de dibujo, un dedo (o el ratón) dibuja y dos dedos mueven el mapa y hacen zoom. Para mover fichas, vuelve a «Seleccionar».",
  toolsLabel: "Herramienta",
  tools: {
    select: "Seleccionar",
    stroke: "Mano alzada",
    line: "Línea",
    arrow: "Flecha",
    rectangle: "Rectángulo",
    circle: "Círculo",
    eraser: "Goma",
  },
  toolHelp: {
    select:
      "Mueve fichas y elige un dibujo tocándolo. Con el mapa no pasa nada.",
    stroke: "Arrastra para dibujar a mano alzada.",
    line: "Arrastra de un extremo al otro de la línea.",
    arrow: "Arrastra desde el origen hasta donde debe apuntar la flecha.",
    rectangle: "Arrastra de una esquina a la esquina contraria.",
    circle: "Arrastra desde el centro hasta el borde del círculo.",
    eraser:
      "Toca un dibujo para borrarlo, o pasa por encima de varios. Los rectángulos y círculos se borran por su borde al pasar, y también por dentro al tocar.",
  },
  color: "Color",
  thickness: "Grosor",
  thicknesses: {
    thin: "Fino",
    medium: "Medio",
    thick: "Grueso",
    heavy: "Muy grueso",
  },
  hideNew: "Dibujar oculto a la mesa",
  hideNewHelp:
    "Los dibujos nuevos solo los ves tú, con trazo discontinuo, hasta que los muestres.",
  undo: "Deshacer dibujo",
  undoHelp:
    "Ctrl+Z deshace la última acción del tablero según la herramienta: con «Seleccionar», la de las fichas; con cualquier herramienta de dibujo o la goma, la de los dibujos.",
  count: "{{drawings}} de {{max}} dibujos en esta escena.",
  listLabel: "Dibujos de la escena",
  listHelp: "Elige un dibujo para cambiarlo o borrarlo.",
  listEmpty: "Esta escena todavía no tiene dibujos.",
  kinds: {
    stroke: "Trazo",
    line: "Línea",
    arrow: "Flecha",
    rectangle: "Rectángulo",
    circle: "Círculo",
    gif: "GIF",
  },
  item: "{{kind}} {{n}}",
  hiddenSuffix: "{{name}} (oculto a la mesa)",
  selected: "Dibujo elegido: {{name}}",
  nothingSelected:
    "Elige un dibujo del tablero (con «Seleccionar») o de la lista para cambiarlo.",
  deselect: "Dejar de elegir",
  hide: "Ocultar a la mesa",
  show: "Mostrar a la mesa",
  isHidden:
    "Oculto: los jugadores y la pantalla no lo ven ni saben que existe. Tú lo ves pálido y a rayas.",
  isShown: "Visible: los jugadores y la pantalla lo ven.",
  remove: "Borrar dibujo",
  removeHelp: "Puedes recuperarlo con «Deshacer dibujo».",
  notices: {
    conflict:
      "La escena había cambiado y tu dibujo no se ha guardado. Se ha vuelto a cargar el tablero: repítelo.",
    limit: "No caben más dibujos: una escena admite 2000.",
    invalid_asset: "No se ha podido guardar el dibujo.",
    invalid_character: "No se ha podido guardar el dibujo.",
    invalid_zone: "No se ha podido guardar el dibujo.",
    not_found: "El dibujo ya no existe. Se ha vuelto a cargar el tablero.",
    notConnected:
      "No hay conexión con el tablero y el dibujo no se ha guardado. Espera a que vuelva.",
    lost: "El servidor no ha confirmado el dibujo. Se ha vuelto a cargar el tablero: comprueba cómo ha quedado.",
  },
  dismiss: "Cerrar aviso",
} as const;
