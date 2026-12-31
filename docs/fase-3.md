# Fase 3: Personajes y dados

Requisitos: PE-1, PE-2, PE-3, PE-4, PE-5, PE-6, PE-7, PE-10, DA-1, DA-2, DA-3, DA-4, DA-5, DA-6, DA-7 y DA-8. Cómo ejecutar las tareas: [ejecucion.md](ejecucion.md).

**Resultado:** un novato crea su personaje sin ayuda y tira los dados desde él.

### [x] F3-1 Revisar el plan

**Modelo:** sonnet · **Depende de:** fase 2 (abierta solo por F2-14 y F2-16) · **Propietario:** responde P-03, P-05 y P-06

- Contrasta este documento con el código y las [preguntas abiertas](decisiones.md#preguntas-abiertas).

**Hecho cuando:** el plan está corregido y las tres preguntas están resueltas.

**Resultado:** el propietario aprobó el plan el 30-12-2026. P-03, P-05 y P-06 resueltas (D-56 a D-58). Desfases encontrados: faltaban datos en el contenido importado (F3-1b, nueva), no había tiempo real por sala (lo construye F3-10 y lo usa F3-13) y las revisiones de F3-5 y F3-13 quedan pendientes porque no se usan subagentes.

Orden de ejecución: F3-1b, F3-2, F3-3, F3-4, F3-12, F3-5, F3-6, F3-7, F3-8, F3-11, F3-9, F3-10, F3-13, F3-14, F3-15, F3-16, F3-17 y F3-18.

### [x] F3-1b Datos que faltan para crear personajes

**Modelo:** sonnet · **Depende de:** F3-1

- Con el importador, nunca a mano: la fila de nivel 1 de la tabla de rasgos de cada clase, las invocaciones del brujo, las propiedades y maestrías de armas, los linajes de especie, el equipo inicial estructurado, los idiomas, el conjunto estándar, el coste en puntos, los modificadores y los puntos de golpe por clase.
- Auditoría contra el PDF, como en F2-10.

**Hecho cuando:** todo dato que usa el motor sale de un fichero generado y la auditoría pasa.

**Resultado:** `scripts/creation.ts` genera `content/es/creation.json` (esquema en `src/creation-data.ts`, cargado como `catalog.creation`) y añade 23 apartados a `rules.json`: 10 propiedades de armas, 8 maestrías y 5 invocaciones sin requisitos.

- La fila de nivel 1 de cada tabla de clase se compara con el texto del rasgo (trucos, conjuros preparados y maestría con armas): si no coinciden, la importación falla.
- Los conjuros recomendados salen de las frases «Se recomiendan …» y su número debe cuadrar con la tabla.
- El equipo inicial se convierte en IDs y monedas; un objeto que no esté en las tablas hace fallar la importación. «Libro de conjuros» no es una fila de equipo: se guarda como libro con esa nota.
- `scripts/audit.ts` no encuentra ningún trozo de texto ausente del PDF. `creation.json` no son entradas: lo cubre `src/creation.test.ts`, que comprueba que cada ID existe.

### [x] F3-2 Modelo de personaje

**Modelo:** opus · **Depende de:** F3-1

- Amplía `game-system` con esquema, migraciones, valores derivados y acciones que se pueden tirar.
- Separa las **elecciones** (clase, conjuros), el **estado** (puntos de golpe, espacios gastados) y lo **derivado**, que nunca se guarda.
- Tabla `character` con `schemaVersion` y repositorio. Las ediciones simultáneas no se pisan en silencio.

**Hecho cuando:** un personaje guardado con una versión anterior de ejemplo se migra al leerlo.

**Resultado:** contrato `CharacterModel` en `game-system`; `system-dnd5e/src/character.ts` con las elecciones, el estado y la migración (versión actual 2; la 1 es un ejemplo creado para probar la migración, nunca se publicó); tablas `character` y `character_change` y `packages/db/src/characters-repository.ts`. Cada escritura exige la revisión leída y queda registrada con su autor (D-56); se puede deshacer un paso. Al expulsar a un jugador sus personajes salen de la sala.

### [x] F3-3 Casos de referencia

**Modelo:** sonnet · **Depende de:** F3-2

- Un personaje de nivel 1 por clase con todos sus valores calculados a mano desde el manual importado, citando la entrada que justifica cada número.
- Hazlo **sin mirar ni ejecutar** el motor de cálculo.

**Hecho cuando:** hay un caso por clase con características, salvaciones, habilidades, clase de armadura, puntos de golpe, ataques y conjuros.

**Resultado:** `packages/system-dnd5e/src/reference-cases.ts`, con un personaje por clase, calculado a mano y guardado en un commit anterior al motor. Límite: lo escribió el mismo agente que después programó el motor, así que la independencia es débil; conviene que el propietario compruebe a mano dos o tres hojas.

### [x] F3-4 Motor de cálculo

**Modelo:** sonnet · **Depende de:** F3-3

- En `system-dnd5e`, código puro. Cada valor devuelve su total y la lista de sumandos con su origen.
- Informa de elecciones inválidas o pendientes con mensajes para novatos.

**Hecho cuando:** pasan todos los casos de F3-3. Si hay discrepancias, se resuelven con el manual, no cambiando el caso para que pase.

**Resultado:** `packages/system-dnd5e/src/engine/`: `sheet.ts` (cada número con sus sumandos y su origen), `options.ts` (qué se puede elegir y cuántos; lo usan la validación y el asistente), `validate.ts`, `spells.ts` e `inventory.ts`. Los doce casos de F3-3 pasan sin haber cambiado ningún número. Para comprobar que las pruebas detectan fallos se rompieron a propósito tres reglas (dureza enana, armas sutiles y pericia): las tres hicieron fallar la batería. El conjuro de «Armadura de sombras» aparece como «a voluntad», distinto de los preparados.

### [x] F3-5 API de personajes

**Modelo:** haiku · **Depende de:** F3-4 · **Revisión:** sonnet

- Crear, editar, duplicar, borrar y asignar a una sala. Subir retrato se deja para la fase 4; de momento, uno de una lista propia.
- El resto de jugadores recibe solo nombre, clase, retrato y estado aproximado.

**Hecho cuando:** un test comprueba campo a campo lo que recibe otro jugador.

**Resultado:** `apps/server/src/routes/characters.ts` (`/api/characters` y `/api/rooms/:roomId/characters`) y `characterAccess`/`canCharacter` en `core`. Crear, editar, terminar, tirar características (una vez), duplicar, borrar y cambiar de sala; el retrato se elige de una lista propia. Otro jugador recibe exactamente nombre, clase, retrato y estado aproximado (test campo a campo); los borradores ajenos responden 404. Revisada después con Sonnet (ver «Revisión de F3-5 y F3-13»).

### [x] F3-6 Estructura del asistente

**Modelo:** sonnet · **Depende de:** F3-5

- Pasos definidos por el sistema, avance visible, vuelta atrás y borrador guardado solo.
- Cambiar una elección anterior avisa de lo que se pierde.

**Hecho cuando:** se cierra el navegador a mitad y se continúa desde otro dispositivo.

**Resultado:** `packages/system-dnd5e` define los pasos, las opciones y lo que se pierde al cambiar (`engine/view.ts`, `changes.ts`); el servidor lo sirve en `GET /api/characters/:id/assistant` y la web está en `apps/web/src/features/characters/` (`Wizard.tsx`, `useDraft.ts`).

- Cada cambio se guarda solo, en orden y con la revisión anterior; si otro dispositivo escribió antes, se recarga y se avisa. Cambiar clase, trasfondo o especie pide confirmación con la lista de lo que se pierde.
- Probado en `e2e/z-characters.e2e.ts`: se deja a medias y se continúa en otro navegador, solo con la cookie de sesión, en el mismo paso.
- No se ha probado el conflicto entre dos dispositivos abiertos a la vez desde la web (sí en la API: 409).

### [x] F3-7 Pasos del asistente

**Modelo:** haiku · **Depende de:** F3-6

- Clase, trasfondo, especie, características, conjuros, equipo y detalles, en el orden del SRD.
- Los pasos que no afectan a una clase no aparecen.

**Hecho cuando:** se puede crear un personaje válido de cada clase, y un test lo recorre para todas.

**Resultado:** Clase, trasfondo, especie, características, conjuros, equipo y detalles. El paso de conjuros no aparece en las clases que no los tienen.

- El recorrido de todas las clases se prueba en el motor (`engine/recommend.test.ts`): cada clase con cada especie y cada trasfondo da un personaje válido. En el navegador solo se recorre el mago.
- Trasfondos y especies no tienen texto descriptivo en el SRD: la tarjeta muestra lo que dan (características, dote, habilidades, velocidad, capacidades).

### [x] F3-8 Ayudas y recomendaciones

**Modelo:** sonnet · **Depende de:** F3-7 · **Propietario:** revisa el tono

- Cada decisión explica en una o dos frases qué cambia al jugar. Una opción marcada como recomendada para empezar, con su motivo.
- Un camino rápido que acepta todas las recomendaciones.

**Hecho cuando:** el camino rápido crea un personaje válido con cada clase, y ninguna ayuda contradice el manual.

**Resultado:** Ayuda de una o dos frases en cada paso y en cada decisión (`i18n/characters.es.ts`), una opción «Recomendado» en cada lista y «Rellenar con lo recomendado» (`engine/recommend.ts`).

- Las clases usan la frase y la dificultad de la tabla del SRD; las habilidades, sus «ejemplos de usos».
- Donde el SRD no recomienda nada (luchador, enano, linajes, conjuros de la dote), la recomendación es del proyecto.
- **Pendiente del propietario:** revisar el tono de las ayudas y esas recomendaciones.

### [x] F3-9 Hoja de personaje

**Modelo:** sonnet · **Depende de:** F3-4, F3-5

- Pensada para usar con una mano en el móvil: lo que más se usa en la mesa, arriba.
- Tocar un número muestra de dónde sale. Tocar un término abre su explicación.

**Hecho cuando:** funciona a 360 px de ancho y cada valor derivado muestra su desglose.

**Resultado:** `apps/web/src/features/characters/CharacterSheet.tsx`: arriba puntos de golpe, clase de armadura, iniciativa, velocidad, percepción pasiva y competencia; luego ataques, características, habilidades, conjuros, usos, equipo, rasgos y competencias. Cada número calculado abre su desglose.

- Las etiquetas sin entrada de glosario (lista de F2-13) abren el pasaje literal de la regla que las explica (`features/characters/terms.ts`; un test comprueba que cada enlace existe). Sin explicación propia quedan «Herramientas», «Usos limitados» y «Notas», que no son términos de juego.
- Probado en `e2e/z-characters.e2e.ts` a 360 px. No se ha probado en un móvil real ni con lector de pantalla.

### [x] F3-10 Estado durante la partida

**Modelo:** haiku · **Depende de:** F3-9

- Daño, curación, puntos de golpe temporales, espacios de conjuro, inventario, condiciones y descansos.
- Deshacer el último cambio. Los cambios llegan en directo al máster.

**Hecho cuando:** los tests cubren quedar a cero, curar por encima del máximo, daño con puntos temporales y ambos descansos.

**Resultado:** Las reglas están en `packages/system-dnd5e/src/engine/play.ts` (daño, curación, puntos temporales, muerte instantánea, salvaciones contra muerte, ambos descansos, usos, estados, cansancio, inventario y monedas), con tests. API `POST /api/characters/:id/play` y `/undo`; en la web, `PlayPanels.tsx`.

- El dado de golpe del descanso corto lo tira el servidor. Deshacer vuelve un paso y solo sobre cambios de partida.
- En directo: `apps/server/src/room-hub.ts` avisa por `/ws` de qué ha cambiado, solo a quien puede verlo; los datos se piden después por HTTP, filtrados. La sala muestra los personajes de la mesa. Probado en e2e: el máster ve caer a un personaje sin recargar.
- Las salvaciones contra muerte se marcan a mano; tirarlas no las apunta solas.

### [x] F3-11 Personajes pregenerados

**Modelo:** haiku · **Depende de:** F3-8

- Uno por clase, hechos con el asistente, con una frase sobre cómo se juega. Se copian al elegirlos.

**Hecho cuando:** todos pasan la validación del motor.

**Resultado:** `packages/system-dnd5e/src/pregenerated.ts`: uno por clase, con las elecciones del camino rápido del asistente y nombres inventados por el proyecto. En «Mis personajes», «Empezar con un personaje ya hecho», con una frase por clase; elegir uno crea una copia terminada y con equipo. Un test valida los doce.

- **Pendiente del propietario:** revisar las doce frases.

### [x] F3-12 Motor de tiradas

**Modelo:** sonnet · **Depende de:** F3-2

- Analizador de fórmulas con límites de dados, caras y longitud. Ventaja y desventaja con el dado descartado en el resultado.
- Generador criptográfico sin sesgo de módulo. En los tests se sustituye por uno fijo.

**Hecho cuando:** hay tests de fórmulas inválidas y desmesuradas, y una prueba estadística de uniformidad para cada tipo de dado.

**Resultado:** `packages/core/src/dice.ts`: fórmulas de dados y números (sin evaluar código), con límites de 60 caracteres, 40 dados, 10 términos y d4, d6, d8, d10, d12, d20 y d100. Generador criptográfico con descarte para evitar el sesgo de módulo, sustituible en los tests. La prueba de uniformidad usa un umbral de una falsa alarma por millón de ejecuciones para que no falle al azar.

### [x] F3-13 Tiradas en la sala

**Modelo:** sonnet · **Depende de:** F3-4, F3-12 · **Revisión:** sonnet

- Tabla `roll`, API para tirar desde la hoja o libre, e historial en directo por WebSocket. El cliente pide «tirar Sigilo»; el servidor pone los modificadores.
- Tiradas ocultas del máster según [arquitectura.md](arquitectura.md#tiradas-ocultas).
- Un reintento de red no repite la tirada.

**Hecho cuando:** un test demuestra que un jugador no recibe nada, ni un hueco en la numeración, cuando el máster tira en oculto.

**Resultado:** Tabla `roll` (migración `0008`), `POST /api/rolls`, historial `GET /api/rooms/:roomId/rolls` y `POST …/reveal`; historial en directo en la sala (`apps/web/src/features/dice/RollHistory.tsx`), con tirada libre.

- El navegador dice qué tirar; los modificadores salen de `engine/rolls.ts` y los dados del servidor. Un reintento con el mismo identificador devuelve la misma tirada.
- Oculta: el test `rolls.test.ts` comprueba que la respuesta que recibe un jugador es idéntica byte a byte antes y después. No hay numeración. Revelarla crea una tirada nueva sin referencia a la original.
- Una hoja fuera de sala puede tirar, pero no se guarda en ningún historial.
- Revisada después con Sonnet (ver «Revisión de F3-5 y F3-13»).

### [x] F3-14 Dados en 2D

**Modelo:** haiku · **Depende de:** F3-9, F3-13

- El flujo completo de [arquitectura.md](arquitectura.md#experiencia): preparar, lanzar, resultado y desglose tocable. Animación 2D sencilla.
- Define una interfaz de «escenario de dados» que después implementará la versión 3D.

**Hecho cuando:** se tira cualquier valor de la hoja, también solo con teclado y con el movimiento reducido activado.

**Resultado:** Junto a cada número de la hoja hay un botón de dado (un toque); abre los dados preparados, se lanzan deslizando hacia arriba o con «Lanzar», y el resultado se desglosa con cada sumando explicable. La interfaz del escenario está en `apps/web/src/features/dice/stage.ts`; el escenario 2D, en `Stage2D.tsx`.

- Probado en e2e solo con teclado y con movimiento reducido. El gesto de deslizar no se ha probado en un dispositivo táctil.

### [x] F3-15 Prueba técnica de los dados 3D

**Modelo:** opus · **Depende de:** F3-14

- Página de pruebas con d4, d6, d8, d10, d12, d20 y d100 que caen siempre en el resultado dado, con el método de [arquitectura.md](arquitectura.md#resultado).
- Comprueba que `three`, `@react-three/fiber`, Rapier y `react-konva` aceptan la misma versión de React.

**Hecho cuando:** 200 lanzamientos simulados por dado terminan con la cara correcta arriba y ninguno queda apoyado en una arista.

**Resultado:** `/lab/dice` (solo en desarrollo) tira d4, d6, d8, d10, d12, d20 y d100 y caen en el número pedido. La física (Rapier) se calcula entera antes de animar y luego se intercambian los números para que el resultado quede arriba (`features/dice/three/simulate.ts`). El test hace 200 lanzamientos por dado y comprueba la cara de arriba y que el dado quede plano. `three` 0.188, `@react-three/fiber` 9.8 (admite React >=19 <19.4), Rapier 0.21 y `react-konva` 19.3 funcionan con React 19.3.1. El código 3D con la física pesa unos 5,3 MB (1,9 MB comprimido) y va en un fragmento aparte. Comprobado con capturas en Chrome de escritorio; en un móvil, no.

### [x] F3-16 Dados 3D en la aplicación

**Cerrada el 31-12-2026:** el propietario confirmó que lo ha probado y funciona.

**Modelo:** sonnet · **Depende de:** F3-15 · **Propietario:** la prueba en su móvil

- Lanzar deslizando, detener con un toque, y efectos del 20 y el 1 naturales. Carga diferida.
- Si no hay WebGL o los fotogramas caen, pasa a 2D por sí sola.

**Hecho cuando:** va fluida en un móvil Android de gama media, el resto de la web no descarga `three` y el propietario da el visto bueno.

**Resultado (pendiente del propietario):** la tirada usa los dados 3D con la misma interfaz que los 2D. Se lanza deslizando hacia arriba (un deslizamiento más largo tira más fuerte), se detiene con un toque, y un 20 o un 1 naturales dejan un anillo dorado o rojo bajo el dado. El código 3D se descarga con la primera tirada (lo comprueba el e2e). Pasa a 2D sin WebGL 2, con los 3D o la animación desactivados, con movimiento reducido, con más de doce cuerpos, si falla la carga o si al empezar la animación va por debajo de unos 22 fotogramas por segundo. **No se ha probado en ningún móvil ni con un dedo**: la casilla queda abierta hasta la prueba del propietario en un Android de gama media.

### [x] F3-17 Colores, sonido y vibración

**Modelo:** haiku · **Depende de:** F3-16

- Color de dados por jugador con contraste legible, sonidos generados en el navegador (D-60), vibración y sus interruptores.

**Hecho cuando:** los ajustes se conservan, y cada par de colores ofrecido tiene un contraste de al menos 4,5:1.

**Resultado:** En la ventana de tirada hay «Ajustes de los dados»: color (ocho), animación, 3D, sonido y vibración. Se guardan en el dispositivo. El color viaja con la tirada y el historial de la sala lo muestra junto al nombre. Un test comprueba el contraste de 4,5:1 de cada color con su número. Los sonidos se generan con Web Audio (D-60). El sonido no se ha escuchado y la vibración no se ha probado en ningún dispositivo.

### [x] F3-18 Prueba con novatos y cierre

**Cerrada el 31-12-2026:** el propietario confirmó que lo ha probado y funciona.

**Modelo:** haiku · **Depende de:** F3-10, F3-11, F3-17 · **Propietario:** busca a dos personas que no hayan jugado

- Prueba de extremo a extremo: crear, tirar y ver la tirada en otro dispositivo.
- Guion de observación para los novatos: dónde dudan, qué preguntan y cuánto tardan. Corrige lo que les bloquee.
- Actualiza `AGENTS.md`, el roadmap, las decisiones y los modelos recomendados.

**Hecho cuando:** ambos terminan su personaje sin preguntar a nadie.

**Resultado (parcial):** el recorrido de extremo a extremo está en `apps/web/e2e/z-characters.e2e.ts` (crear, tirar y ver la tirada en otro dispositivo) y el guion de observación en [prueba-novatos.md](prueba-novatos.md). Falta la prueba con las dos personas.

## Notas y pendientes

**Fase cerrada el 31-12-2026:** el propietario confirmó las pruebas y revisiones de esta lista. Se conserva como referencia de lo que se pedía:

- **F3-16:** probar los dados 3D en un Android de gama media. Hay que ver que van fluidos, que se lanzan deslizando, que un toque los detiene y cuánto tarda la primera tirada (descarga unos 1,9 MB comprimidos). Solo se han visto en Chrome de escritorio.
- **F3-18:** probar con dos personas que no hayan jugado, con el guion de [prueba-novatos.md](prueba-novatos.md).
- **F3-8 y F3-11:** revisar el tono de las ayudas, las recomendaciones que no vienen del SRD (D-61) y las doce frases de los pregenerados.
- **F3-3:** comprobar a mano dos o tres hojas: los casos de referencia y el motor los escribió el mismo agente.

Sin probar: gesto de deslizar en una pantalla táctil, sonido, vibración, móvil real, lector de pantalla, Docker y el conflicto entre dos dispositivos abiertos a la vez desde la web. F3-6, F3-7 y F3-8 quedaron en un solo commit.

### Revisión de F3-5 y F3-13

Hecha por un subagente con Sonnet. No encontró fugas en las tiradas ocultas ni en la vista de otro jugador.

Corregido, con tests:

- Los permisos y la ficha se leían antes de recibir el cuerpo de la petición: retenerlo permitía repetir la tirada de características, saltarse la validación o escribir tras ser expulsado.
- Añadir más de 200 objetos dejaba la hoja ilegible. Ahora se rechaza, y ninguna escritura guarda datos que no se puedan volver a leer.
- Deshacer exige la revisión que se está viendo.
- Un `requestId` elegido por el cliente podía suplantar la revelación de una tirada oculta; y repetirlo con otro contenido devolvía la tirada anterior.
- El ID `constructor` rompía un borrador. Expulsar a un jugador cambia ahora la revisión de sus hojas.

Anotado y sin corregir:

- Un WebSocket abierto sigue recibiendo avisos (solo identificadores) después de cerrar sesión o caducar esta.
- No hay límite de personajes ni de ritmo, y `roll` y `character_change` crecen sin fin.
- En una sala archivada se puede seguir jugando y tirando.
- Deshacer un descanso corto permite volver a tirar el dado de golpe.
- Deshacer no restaura `schemaVersion`: hay que resolverlo antes de la próxima migración de hojas.
- Expulsar a un jugador no avisa por `/ws`.
- Fuera de sala, un reintento vuelve a tirar.
- No hay tests de `/ws` de extremo a extremo.

**Pregunta para el propietario:** ¿puede un jugador deshacer un cambio que ha hecho el máster? Ahora puede, si es el último y lo está viendo.

