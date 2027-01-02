# Fase 5: Partida en vivo

Requisitos: PV-2, PV-3, PV-4, PA-2, PA-3, PA-4, PA-5, DA-9, DA-10, TA-9 y TA-10. Cómo ejecutar las tareas: [ejecucion.md](ejecucion.md).

**Resultado:** un combate completo sin papel, con los dados rodando en la TV.

### [x] F5-1 Revisar el plan

**Modelo:** sonnet · **Depende de:** fase 4 · **Propietario:** prioriza según la partida real

- Contrasta este documento con el código y con las incidencias de F4-16.

**Hecho cuando:** el plan está corregido y el orden refleja lo que más echó en falta el grupo.

**Resultado (02-01-2027):** el propietario eligió empezar por el combate. Orden: F5-2, F5-3, F5-4, F5-5, F5-6 y después la pantalla (F5-7 a F5-11) y el mapa (F5-12 a F5-14). No hay incidencias anotadas de F4-16. Contrastado con el código:

- El bestiario va aparte del catálogo del manual, que lee cualquiera con sesión (F5-2).
- Un combate es de la sala, no de una escena, y necesita una tabla nueva: desplegarlo exige permiso y copia previa (F5-3).
- La vida de un personaje sigue en su hoja; el combate no la copia (F5-3).
- F5-4 es sobre todo interfaz y textos: se hace con `sonnet`, no con `haiku` (observado en la fase 4).
- F5-12 solo tiene que cubrir los mapas de imagen (D-84) y F5-10 parte del aviso de tiradas que ya llega a la pantalla (D-77).
- Poner en el mapa las fichas de los enemigos quedó fuera al revisar el plan; el propietario lo pidió después (F5-4a y F5-4b).

### [x] F5-2 Importar el bestiario

**Modelo:** haiku · **Depende de:** F5-1

- Con el importador de la fase 2. Ataques, daño y salvaciones como datos que se puedan tirar.
- Solo el máster ve el bestiario durante la partida.

**Hecho cuando:** el número de criaturas coincide con el índice del PDF y se ha comparado con él una muestra del 10 %.

**Resultado:** 330 criaturas, las mismas del «Índice de perfiles», en `content/es/monsters.json` (`scripts/monsters.ts`, `loadBestiary`, D-91). En lugar de una muestra se compararon todas, por dos modos de `pdftotext` distintos del que lee el importador: el texto de cada rasgo (`scripts/audit.ts monster`) y CA, iniciativa, PG, VD y características (`scripts/audit-monsters.ts`), sin diferencias. Las medias de dados, los modificadores y las puntuaciones de iniciativa cuadran entre sí. No se comparó mirando el PDF renderizado (falta `pdftoppm`); la división en rasgos se comprobó buscando nombres de rasgo dentro de otros textos. Errata de la fuente que se mantiene: la salvación de Inteligencia del dragón blanco joven aparece como «2», sin signo.

### [x] F5-3 Modelo de combate

**Modelo:** sonnet · **Depende de:** F5-1 · **Revisión:** sonnet

- Combatientes, iniciativa, empates, ronda, turno, puntos de golpe y condiciones de enemigos. Entradas y salidas a mitad de combate.
- Vistas por audiencia: un enemigo oculto no aparece ni deja hueco, y de los visibles solo se conoce su estado aproximado.

**Hecho cuando:** los tests cubren retirar a quien tiene el turno, un combatiente oculto en medio del orden y recuperar el combate tras reiniciar.

**Resultado:** lógica pura en `core/src/combat.ts`, mensajes en `protocol/src/combat.ts`, tabla `combat` (migración 0016) y rutas en `apps/server/src/routes/combat.ts` (`/api/rooms/:roomId/combat`, `/combat/roll`, `/bestiary` y `/api/displays/combat`). Decisiones en D-92. La revisión por otro modelo **está sin hacer**.

### [x] F5-4 Interfaz de combate

**Modelo:** sonnet · **Depende de:** F5-2, F5-3

- Para el máster: añadir enemigos en grupo, tirar iniciativa, pasar turno, aplicar daño y tirar ataques.
- En la pantalla: orden de turnos junto al tablero. En el móvil: aviso de «te toca» y «eres el siguiente».

**Hecho cuando:** pasar turno y aplicar daño cuestan dos toques o menos.

**Resultado:** pestaña «Combate» del panel del tablero para el máster, orden de turnos sobre el tablero en la pantalla y, para quien juega, la iniciativa y los avisos en «Jugar» y en su hoja (`features/combat/`). Pasar turno es un toque; el daño, abrir a la criatura, escribir la cantidad y «Daño». Probado con tres navegadores en `e2e/z-zzcombat.e2e.ts`, también a 360 px. Si el primer turno es de una criatura oculta, la mesa sigue viendo «Preparando el combate» hasta el primer turno visible (D-92). Sin probar en una partida real.

### [x] F5-4a Fichas de los enemigos en el mapa

**Modelo:** sonnet · **Depende de:** F5-4 · **Propietario:** pedida tras probar el combate

- La ficha es la cara del combatiente: aparece al añadirlo, lleva su nombre y su tamaño, y desde ella se aplica daño.
- El turno y los caídos se ven en el mapa. La mesa solo tiene en los turnos a los enemigos que ve (D-93).

**Hecho cuando:** un combate con mapa se dirige sin buscar a las criaturas en la lista.

**Resultado:** enlace en el combate, sin migración; el tablero avisa al combate antes de enviar cada cambio. Probado en `combat-tokens.test.ts` (también con niebla) y en el E2E del combate con una escena en la tele. Sin probar en una partida real.

### [x] F5-4b Preparar encuentros en una escena

**Modelo:** sonnet · **Depende de:** F5-4a · **Propietario:** lleva migración

- Colocar de antemano en una escena fichas del bestiario, sin empezar el combate.
- Al llegar, añadirlas todas al combate de una vez.

**Hecho cuando:** un encuentro preparado entra en combate con un toque.

**Resultado:** en «Añadir enemigos», «Solo prepararlos en este mapa» pone las fichas sin empezar el combate (ocultas salvo que se diga otra cosa). Con fichas preparadas en la escena, el panel ofrece meterlas todas, con los personajes si no había combate, y mostrarlas a la mesa. La ficha guarda su criatura (`token.monster_id`, migración 0017), que la mesa no recibe, igual que las letras del máster. Deshacer el borrado de una ficha la devuelve a su combatiente. Probado en `combat-tokens.test.ts` y en el E2E del combate. Sin probar en una partida real.

### [x] F5-4c Ataque guiado de los monstruos

**Modelo:** sonnet · **Depende de:** F5-4 · **Propietario:** pedida al probar los dados sueltos

- Elegir a quién, saber si acierta y aplicar el daño sin conocer las reglas (D-95).
- Ventaja y desventaja, con su explicación a un toque.

**Hecho cuando:** un máster novato ataca y quita vida sin consultar la CA ni sumar nada.

**Resultado:** «Atacar» abre el ataque en la fila de la criatura (`AttackPanel.tsx`, `POST /combat/attack`); los dados sueltos quedan plegados debajo. Al construirlo se vio que el importador sumaba siempre los extras con condición: los goblins añadían 1d4 sin tener ventaja. Corregido en cinco entradas (cuatro de goblin y una del remorhaz); el extra por ventaja se suma solo al atacar con ventaja. Los estados (derribado, apresado…) y la cobertura no cambian la tirada por sí solos. Sin probar en una partida real.

### [x] F5-4d Elegir qué enemigos entran, sala por sala

**Modelo:** sonnet · **Depende de:** F5-4b · **Propietario:** pedida al probar una mazmorra

- Combatir sala por sala: meter solo los enemigos que toca y dejar el resto preparados.
- Controlar qué ve la mesa de los que esperan.

**Hecho cuando:** en una mazmorra con enemigos en varias salas, se empieza el combate de una sin arrastrar las demás.

**Resultado:** lista «Enemigos preparados» agrupada por sala (por criatura en un mapa sin salas), con las descubiertas marcadas; cada sala o criatura se mete, se muestra o se oculta, y la ficha preparada tiene «Meter en el combate» (D-97). Probado en `prepared.test.ts`, `combat-tokens.test.ts`, el E2E del combate y, a mano, en una mazmorra generada. Sin probar en una partida real.

### [x] F5-5 Lógica de la ayuda de turno

**Modelo:** sonnet · **Depende de:** F5-3

- En `system-dnd5e`: a partir de la hoja, qué puede hacer el personaje, agrupado por acción, acción adicional, movimiento y reacción.
- Cada opción lleva explicación, tirada y motivo si no está disponible. No tiene en cuenta el tablero.

**Hecho cuando:** hay un caso revisado contra el manual por cada clase, más los de estar a cero puntos de golpe, sin espacios de conjuro y con condiciones que limitan.

**Resultado:** `turnHelp` en `system-dnd5e/src/engine/turn.ts`, sobre los personajes de referencia, con un caso por clase en `turn.test.ts`. Los dados de conjuros, rasgos y la poción están en `effects.ts`, y una tirada nueva (`effect`) los lanza en el servidor (D-96). Quedan fuera: la penalización por cansancio en las tiradas (la ayuda la avisa), la munición y saber si ya se está enfurecido o concentrado. Sin revisar por otra persona.

### [x] F5-6 Interfaz de la ayuda de turno

**Modelo:** haiku · **Depende de:** F5-4, F5-5

- «¿Qué puedo hacer en mi turno?» desde la hoja, abierta sola cuando toca si el jugador quiere. Se marca a mano lo gastado y se reinicia al empezar el turno.

**Hecho cuando:** se elige y tira un ataque desde la ayuda sin pasar por otra pantalla.

**Resultado:** botón en la hoja y panel por grupos (`features/turn/`), con la ayuda calculada en el servidor (`GET /api/characters/:id/turn`). Desde cada opción se tira, se gasta el uso o el espacio y se lee el manual. Lo gastado se guarda en el navegador y vuelve al empezar el turno; «Abrir sola cuando me toque» es opcional y solo actúa con la hoja abierta. Hecho con `sonnet`, no con `haiku`. Probado en el E2E del combate a 360 px. Sin probar en una partida real.

### [ ] F5-7 Control de la pantalla

**Modelo:** haiku · **Depende de:** F5-1

- El servidor guarda qué se muestra: escena, imagen, pista o vídeo. El máster ve una miniatura de lo que hay en la TV y vuelve al tablero con un toque.

**Hecho cuando:** una pantalla que se reconecta muestra lo correcto.

### [ ] F5-8 Imágenes, GIF y pistas

**Modelo:** haiku · **Depende de:** F5-7

- Biblioteca por sala, preparada de antemano. Pistas de texto con estilos de carta, cartel y pergamino, legibles a tres metros.
- Una imagen solo es accesible para la pantalla después de mostrarla.

**Hecho cuando:** los GIF se animan y un test comprueba que no se accede a una imagen aún no mostrada.

### [ ] F5-9 Vídeos de YouTube

**Modelo:** haiku · **Depende de:** F5-7

- Pegar un enlace, reproducir, pausar y ajustar el volumen desde el dispositivo del máster. Se guarda solo el ID.
- Aviso claro sin Internet o si el autor no permite incrustarlo. La política de seguridad solo admite el reproductor de YouTube.

**Hecho cuando:** los tests rechazan enlaces que no son de YouTube, y sin conexión se vuelve al tablero.

### [ ] F5-10 Dados en la TV

**Modelo:** sonnet · **Depende de:** F5-7 · **Propietario:** la prueba en su TV

- Los dados lanzados desde el móvil salen de él y ruedan en la pantalla, con el color y el nombre de su dueño. Varias tiradas a la vez sin solaparse.
- Móvil y TV muestran el mismo resultado. Las tiradas ocultas nunca llegan.
- El máster puede desactivarlo. Si la TV va justa, se usa la versión 2D.

**Hecho cuando:** cuatro jugadores tiran a la vez con fluidez, y la pantalla de los otros móviles no adelanta el resultado.

### [ ] F5-11 Agitar para lanzar

**Modelo:** haiku · **Depende de:** F5-10

- Opcional y desactivado de inicio. Pide permiso donde haga falta, evita lanzamientos accidentales y solo se ofrece con HTTPS.

**Hecho cuando:** sin HTTPS o sin permiso, la opción explica por qué no está disponible.

### [ ] F5-12 Niebla de guerra en el servidor

**Modelo:** opus · **Depende de:** F5-1

- Las mazmorras generadas ya tienen su niebla por salas (D-84); esta tarea es para los mapas que son una imagen.
- Zonas reveladas por escena. Jugadores y pantalla reciben el mapa **ya tapado**; el original no es accesible para ellos.
- Las fichas bajo la niebla cuentan como ocultas.
- Mide el coste de regenerar la imagen con el mapa más grande permitido.

**Hecho cuando:** un test descarga todo lo accesible para la pantalla y no encuentra ni un píxel sin revelar.

### [ ] F5-13 Herramientas de niebla

**Modelo:** haiku · **Depende de:** F5-12

- Revelar y tapar con pincel, rectángulo y polígono. Revelar o tapar todo, y deshacer. El máster ve la niebla translúcida.

**Hecho cuando:** revelar una sala del mapa se ve en la TV en menos de medio segundo.

### [ ] F5-14 Medir y plantillas de área

**Modelo:** haiku · **Depende de:** F5-1

- Regla, círculo, cono, línea y cubo en pies y metros, con las casillas afectadas resaltadas. El máster decide si se ven en la pantalla.
- La regla de medida en diagonal sale del manual importado.

**Hecho cuando:** los tests comprueban las casillas de cada forma con ejemplos hechos a mano.

### [ ] F5-15 Cierre

**Modelo:** sonnet · **Depende de:** F5-6, F5-8, F5-9, F5-11, F5-13, F5-14 · **Propietario:** dirige un combate

- Amplía la prueba de fugas de F4-14 a combate, niebla, dados y contenido de pantalla.
- Prueba de extremo a extremo de un combate. Actualiza `AGENTS.md`, el roadmap, las decisiones y los modelos recomendados.

**Hecho cuando:** se dirige un combate completo sin papel y un novato resuelve su turno con la ayuda.

## Notas y pendientes

- PA-5 se adelantó al cerrar la fase 4 (D-77): la pantalla muestra las tiradas públicas. DA-9 (F5-10) sigue pendiente; F5-7 debe contar con este aviso al decidir qué se ve.
