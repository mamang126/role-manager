/** Texts of pairing screens (F4-11). */
export const displaysEs = {
  pairing: {
    title: "Empareja esta pantalla",
    help: "Pide al máster que abra Role Manager en su móvil, entre en «Emparejar pantalla» y escriba este código, o que escanee el QR.",
    codeLabel: "Código de emparejamiento",
    qr: "QR para emparejar esta pantalla",
    loading: "Pidiendo un código…",
    expiresMin: "caduca en {{count}} min",
    expiresSec: "caduca en {{count}} s",
    expired: "El código ha caducado.",
    renew: "Pedir un código nuevo",
    failed:
      "No se ha podido pedir un código. Comprueba la conexión y vuelve a intentarlo.",
    tooMany: "Demasiados códigos pedidos. Espera unos minutos.",
    wrongOrigin:
      "Esta pantalla debe abrirse con la dirección con la que se instaló la web.",
    checking: "Comprobando esta pantalla…",
    unpaired: "Sin emparejar",
  },
  pair: {
    title: "Emparejar pantalla",
    intro:
      "Escribe el código que muestra la pantalla de la mesa (una tele o una tablet con /display abierto).",
    noRoom:
      "Solo el máster de una sala puede emparejar pantallas. Crea una sala primero.",
    codeLabel: "Código de seis cifras",
    codeHint: "El código caduca a los 5 minutos.",
    check: "Comprobar código",
    device: "Dispositivo",
    deviceValue: "{{browser}} en {{os}}",
    deviceUnknown: "Dispositivo desconocido",
    requestedAt: "Pedido a las {{time}}",
    sureThisIsIt:
      "Comprueba que es el dispositivo que tienes delante. Si no lo reconoces, no confirmes.",
    room: "Sala",
    nameLabel: "Nombre de la pantalla",
    nameHint: "Para reconocerla en la lista, por ejemplo «Tele del salón».",
    confirm: "Confirmar emparejamiento",
    done: "Pantalla emparejada. Enseguida mostrará el tablero de «{{room}}».",
    toRoom: "Ir a la sala",
    another: "Emparejar otra",
    invalid:
      "Ese código no es válido o ha caducado. Mira el código que muestra ahora la pantalla y vuelve a escribirlo.",
    archived: "Esa sala está archivada y no admite pantallas nuevas.",
    notMaster: "Solo el máster de la sala puede emparejar pantallas.",
  },
  panel: {
    title: "Pantallas",
    help: "Las pantallas emparejadas solo ven el tablero de esta sala: no pueden cambiar nada. Revoca una si ya no la usas o la ha visto alguien que no debía.",
    pair: "Emparejar una pantalla",
    none: "Todavía no hay pantallas emparejadas.",
    pairedOn: "Emparejada el {{date}}",
    lastSeen: "Vista por última vez el {{date}}",
    neverSeen: "Aún no se ha conectado",
    revoked: "Revocada",
    revoke: "Revocar",
    revokeNamed: "Revocar la pantalla «{{name}}»",
  },
} as const;
