/** «¿Qué puedo hacer en mi turno?» (`features/turn/`). */
export const turnEs = {
  open: "¿Qué puedo hacer en mi turno?",
  title: "Tu turno",
  intro:
    "Puedes moverte, hacer una acción y, si algo te la da, una acción adicional. La reacción puede ser en el turno de otro.",
  auto: "Abrir sola cuando me toque",
  reset: "Borrar lo gastado",
  loading: "Cargando…",
  failed: "No se ha podido cargar la ayuda. Cierra y vuelve a abrirla.",
  status: {
    down: "Estás a 0 puntos de golpe. Lo primero es tu tirada de salvación contra muerte.",
    stable: "Estás a 0 puntos de golpe, pero estable: no tiras nada.",
    dead: "Tu personaje ha muerto.",
    incapacitated:
      "Estás incapacitado: no puedes hacer acciones, acciones adicionales ni reacciones.",
  },
  warnings: {
    "attack-disadvantage":
      "Tiras los ataques con desventaja por: {{conditions}}. Lee el estado: puede tener excepciones.",
    "attack-advantage": "Tiras los ataques con ventaja por: {{conditions}}.",
    "check-disadvantage":
      "Tiras las pruebas con desventaja por: {{conditions}}.",
    charmed: "No puedes atacar ni dañar a quien te ha hechizado.",
    exhaustion:
      "Cansancio: resta {{value}} a tus tiradas con d20. La aplicación no lo resta sola.",
    "armor-untrained":
      "Llevas una armadura que no sabes usar: desventaja con Fuerza y Destreza y no puedes lanzar conjuros.",
  },
  groups: {
    start: "Al empezar",
    action: "Acción",
    bonus: "Acción adicional",
    movement: "Movimiento",
    reaction: "Reacción",
    onHit: "Cuando aciertas",
  },
  spent: {
    action: "Acción gastada",
    bonus: "Acción adicional gastada",
    movement: "Movimiento gastado",
    reaction: "Reacción gastada",
  },
  alreadySpent: "Ya la has gastado. Puedes seguir tirando lo que te falte.",
  none: {
    action: "Ahora no tienes ninguna acción.",
    bonus: "No tienes nada que usar como acción adicional.",
    movement: "No puedes moverte.",
    reaction: "No tienes ninguna reacción.",
  },
  sections: {
    attacks: "Atacar",
    spells: "Conjuros",
    features: "Rasgos y objetos",
    basics: "Otras acciones que puede hacer cualquiera",
  },
  reasons: {
    dead: "Tu personaje ha muerto.",
    unconscious: "Estás inconsciente.",
    incapacitated: "Estás incapacitado.",
    "speed-zero": "Tu velocidad es 0.",
    "no-uses": "No te quedan usos.",
    "no-slots": "No te quedan espacios de conjuro.",
    "slot-used": "Ya has gastado un espacio de conjuro en este turno.",
    "armor-untrained":
      "No puedes lanzar conjuros con una armadura que no sabes usar.",
    "heavy-armor": "No puedes con armadura pesada.",
    armored: "Solo sin armadura ni escudo.",
    "takes-too-long": "Tarda minutos: no cabe en un turno de combate.",
  },
  buttons: {
    attack: "Atacar",
    damage: "Daño",
    "two-handed": "Daño a dos manos",
    healing: "Curar",
    "temp-hp": "PG temporales",
    extra: "Daño extra",
    reduce: "Reducir daño",
    deathSave: "Salvación contra muerte",
    spendUse: "Gastar un uso (quedan {{left}})",
    spendSlot: "Gastar un espacio de conjuro (quedan {{left}})",
    manual: "Leer en el manual",
  },
  save: "El objetivo tira salvación de {{abilities}}, CD {{dc}}.",
  or: " o ",
  range: "Alcance: {{range}}",
  trigger: "Cuándo: {{trigger}}",
  quantity: "Tienes {{n}}.",
  distance: "{{metres}} m ({{squares}} casillas)",
  damageType: "Daño {{type}}.",
  mastery: "Maestría: {{name}}.",
  names: {
    unarmed: "Ataque sin armas",
    offhand: "{{name}}: ataque extra",
    throw: "{{name}}: lanzarlo",
    hit: "{{name}}: daño extra",
  },
  basic: {
    unarmed: "Puñetazo, patada o cabezazo.",
    offhand:
      "Un ataque más con otra arma ligera. Normalmente no sumas tu modificador al daño.",
    grapple: {
      name: "Agarrar",
      text: "El objetivo tira una salvación de Fuerza o de Destreza (la que prefiera) o queda agarrado. Necesitas una mano libre, y no puede ser más de un tamaño mayor que tú.",
    },
    shove: {
      name: "Empujar o derribar",
      text: "El objetivo tira una salvación de Fuerza o de Destreza (la que prefiera); si falla, lo alejas 1,5 m o lo derribas. No puede ser más de un tamaño mayor que tú.",
    },
    dash: {
      name: "Correr",
      text: "Este turno puedes moverte otra vez tanto como tu velocidad.",
    },
    disengage: {
      name: "Destrabarse",
      text: "Este turno te mueves sin provocar ataques de oportunidad.",
    },
    dodge: {
      name: "Esquivar",
      text: "Hasta tu próximo turno, quien te ataque y puedas ver tiene desventaja, y tienes ventaja en las salvaciones de Destreza.",
    },
    help: {
      name: "Ayudar",
      text: "Das ventaja a un aliado, en una prueba o en su ataque contra un enemigo a 1,5 m de ti. También sirve para estabilizar a quien está a 0 puntos de golpe (Medicina, CD 10).",
    },
    hide: {
      name: "Esconderse",
      text: "Prueba de Sigilo con CD 15. Hace falta estar a oscuras o tras buena cobertura y que ningún enemigo te vea.",
    },
    search: {
      name: "Buscar",
      text: "Te fijas en algo que no salta a la vista. El máster te dice qué habilidad tirar.",
    },
    study: {
      name: "Estudiar",
      text: "Recuerdas o examinas algo para saber más. El máster te dice qué habilidad tirar.",
    },
    influence: {
      name: "Influir",
      text: "Intentas que un monstruo haga algo: convencerlo, engañarlo, asustarlo…",
    },
    ready: {
      name: "Preparar una acción",
      text: "Dices qué esperas que pase y qué harás entonces. Cuando pase, actúas usando tu reacción.",
    },
    utilize: {
      name: "Usar un objeto",
      text: "Usas un objeto que pide una acción.",
    },
    "opportunity-attack": {
      name: "Ataque de oportunidad",
      text: "Cuando alguien que ves sale de tu alcance, le das un golpe cuerpo a cuerpo.",
    },
    "death-save": {
      name: "Salvación contra muerte",
      text: "Tira un d20: con 10 o más es un éxito. Con tres éxitos te estabilizas y con tres fallos mueres. Un 1 cuenta como dos fallos y un 20 te devuelve 1 punto de golpe. Apunta el resultado en tu hoja.",
    },
    move: {
      name: "Moverte",
      text: "Puedes repartirlo antes y después de actuar. Por terreno difícil avanzas la mitad.",
    },
    "stand-up": {
      name: "Levantarte",
      text: "Cuesta la mitad de tu velocidad y dejas de estar derribado. Luego puedes moverte lo que te quede.",
    },
    crawl: {
      name: "Arrastrarte",
      text: "Sigues derribado y cada metro cuesta dos.",
    },
  },
  notes: {
    cantrip: "Truco: no gasta espacios de conjuro.",
    concentration:
      "Necesita concentración: solo puedes mantener un conjuro así a la vez.",
    "innate-sorcery": "Con Hechicería innata activa, mejora.",
    "after-casting":
      "Solo si ya tienes la llama encendida con tu acción adicional.",
    "while-active": "Solo mientras el conjuro siga activo.",
    "once-per-turn": "Una vez por turno.",
    "replaces-attack": "Ocupa uno de tus ataques.",
    "temp-hp-proficiency":
      "Además ganas tantos puntos de golpe temporales como tu bonificador por competencia.",
    "rage-lasts": "Enfurecido no puedes lanzar conjuros ni concentrarte.",
    "light-extra": "Solo después de atacar con un arma ligera en este turno.",
    "another-light-weapon": "Tiene que ser con otra arma ligera distinta.",
    nick: "Con Mellar, va dentro de la acción de atacar.",
    "pact-weapon": "Arma del pacto: usas Carisma.",
    "heavy-disadvantage": "Demasiado pesada para ti: atacas con desventaja.",
    rage: "Enfurecido, sumas daño.",
    "sneak-attack": "Puede sumar ataque furtivo.",
    "great-weapon-fighting":
      "A dos manos, los 1 y 2 del daño cuentan como 3 (Combate con armas grandes).",
    "martial-arts": "Arma de monje.",
    thrown: "Puedes lanzarla.",
    ammunition: "Gasta munición.",
    loading: "Solo un disparo por acción.",
    reach: "Llega a 3 m.",
    "stealth-disadvantage": "Tu armadura te da desventaja en Sigilo.",
    "halfling-nimbleness":
      "Puedes atravesar el espacio de criaturas más grandes que tú.",
  },
} as const;
