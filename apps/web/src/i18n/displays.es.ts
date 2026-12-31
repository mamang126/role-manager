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
  rolls: {
    title: "Tiradas en la mesa",
    dice: "Dados: {{dice}}",
  },
  screen: {
    start: "Empezar",
    startHelp:
      "Toca para poner esta pantalla en pantalla completa, activar el sonido y evitar que se apague.",
    insecure:
      "Esta web no usa HTTPS, así que el navegador no puede evitar que la pantalla se apague: ajusta el tiempo de apagado en los ajustes del dispositivo.",
    unsupported:
      "Este navegador no puede mantener la pantalla encendida: ajusta el tiempo de apagado en los ajustes del dispositivo.",
    guideLink: "Cómo preparar una tablet o una tele",
  },
  zone: {
    title: "Zona visible en la pantalla",
    help: "Elige qué parte del mapa ve la pantalla de la mesa, a pantalla completa. Los números son píxeles de la imagen del mapa. Mientras escribes, la zona se marca en tu tablero y no se envía nada hasta que pulses «Guardar zona».",
    x: "Izquierda (x)",
    y: "Arriba (y)",
    width: "Ancho",
    height: "Alto",
    save: "Guardar zona",
    whole: "Ver todo el mapa",
    pick: "Elegir zona con el ratón o un dedo",
    picking: "Dibuja la zona sobre el tablero",
    pickHelp:
      "Arrastra con el ratón o con un dedo sobre el tablero para dibujar la zona. Con dos dedos sigues moviendo el mapa. Pulsa el botón otra vez para cancelar.",
    current:
      "La pantalla muestra una zona de {{width}} × {{height}} que empieza en ({{x}}, {{y}}).",
    currentAll: "La pantalla muestra todo el mapa.",
    dirty:
      "Hay cambios sin guardar. La zona marcada en el tablero solo la ves tú hasta que pulses «Guardar zona».",
    notShown:
      "Esta escena no está en pantalla: la zona se guarda, pero la mesa no la ve hasta que la muestres.",
    saving: "Guardando…",
    saved: "Zona guardada.",
    clearedOk: "La pantalla vuelve a mostrar todo el mapa.",
    mapSize: "El mapa mide {{width}} × {{height}}.",
    noMap:
      "Sin mapa en esta escena: la zona puede estar en cualquier sitio del tablero.",
    errors: {
      notNumber: "Escribe un número en los cuatro campos.",
      tooSmall: "La zona debe medir al menos 8 de ancho y de alto.",
      tooLarge: "Esos números son demasiado grandes.",
      outside: "La zona se sale del mapa. Reduce el tamaño o muévela.",
      conflict:
        "La escena ha cambiado mientras tanto. Se ha vuelto a cargar: repite el cambio.",
      invalid_zone: "La zona se sale del mapa. Reduce el tamaño o muévela.",
      notSaved: "No se ha podido guardar la zona. Prueba otra vez.",
      notConnected: "No hay conexión con el tablero. Espera a que vuelva.",
    },
  },
  guide: {
    title: "Cómo preparar la pantalla de la mesa",
    intro:
      "La pantalla de la mesa es una página web que enseña el tablero a todos: puede ser una tablet o una tele. No tiene botones ni muestra nada secreto; solo ve lo que el máster pone en pantalla.",
    warningLabel: "Aviso importante",
    warning:
      "No uses para la pantalla el mismo dispositivo con el que diriges la partida: lo que ves como máster se mostraría en la TV.",
    warningWhy:
      "Si duplicas o envías a la tele el móvil o el ordenador con el que haces de máster, todos verán tus fichas ocultas, tus notas y tus escenas sin preparar. Usa siempre otro dispositivo, o envía solo la pestaña de la pantalla.",
    tabletTitle: "Con una tablet Android",
    tablet1:
      "En la tablet, abre Chrome y escribe la dirección de Role Manager, la misma que usas para jugar, y añade /display al final.",
    tablet2:
      "Verás un código de seis cifras y un QR. En el dispositivo del máster, entra en la sala, pulsa «Emparejar una pantalla» y escribe el código (o escanea el QR). Comprueba que el dispositivo que aparece es la tablet y confirma.",
    tablet3:
      "Cuando aparezca el tablero, toca «Empezar»: la página pasa a pantalla completa, activa el sonido y, si la web usa HTTPS, evita que la tablet se apague.",
    tablet4:
      "Si la web no usa HTTPS, el navegador no puede evitar que se apague. Entonces, en los ajustes de la tablet, pon el tiempo de apagado de pantalla al máximo y deja la tablet enchufada.",
    tvTitle: "Con una tele",
    tvComputerTitle: "Desde un ordenador",
    tvComputer1:
      "En un ordenador que no sea el del máster, abre Chrome, entra en la dirección de Role Manager con /display al final y empareja la pantalla como con la tablet.",
    tvComputer2:
      "En el menú de Chrome (los tres puntos) elige «Guardar, compartir y enviar» y luego «Enviar…». Elige tu tele.",
    tvComputer3:
      "Abre la lista «Fuentes» y elige «Enviar pestaña». Así la tele solo ve esa pestaña y nada más del ordenador.",
    tvComputer4:
      "Toca «Empezar» en esa pestaña y no dejes que el ordenador se suspenda mientras dure la partida.",
    tvAndroidTitle: "Desde un móvil o una tablet Android",
    tvAndroid1:
      "Usa un móvil o una tablet que no sea el del máster. Ábrelo en Chrome con la dirección de Role Manager y /display al final, y empareja la pantalla.",
    tvAndroid2:
      "Duplica su pantalla en la tele: en los ajustes rápidos busca «Enviar pantalla», «Smart View» o «Duplicar pantalla» (el nombre cambia según la marca) y elige tu tele.",
    tvAndroid3:
      "Toca «Empezar» y deja el dispositivo enchufado y con la pantalla encendida.",
    afterTitle: "Después",
    after1:
      "Desde la sala, el máster elige qué zona del mapa se ve («Zona visible en la pantalla» en el tablero) y qué escena está en pantalla.",
    after2:
      "Si la pantalla pierde la conexión, vuelve sola en cuanto la red o el servidor regresan.",
    back: "Volver al inicio",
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
    guideLink: "Cómo preparar una tablet o una tele para la pantalla",
  },
} as const;
