# Fase 4: Tablero y MVP

Requisitos: TA-1, TA-2, TA-3, TA-4, TA-5, TA-6, TA-7, TA-8, PA-1 y SA-4. Cómo ejecutar las tareas: [ejecucion.md](ejecucion.md).

**Resultado:** el máster dirige, la TV lo muestra y se publica la versión 0.1.

### [x] F4-1 Revisar el plan

**Modelo:** sonnet · **Depende de:** fase 1, F0-8 · **Propietario:** responde P-07

- Contrasta este documento con el código y con los resultados de las pruebas en tablet y TV.

**Hecho cuando:** el plan está corregido y P-07 está resuelta.

**Resultado:** P-07 resuelta: no, por ahora. Correcciones al plan:

- **Tarea nueva F4-0 (deshacer):** antes de F4-2, el deshacer de una hoja no deja a un jugador revertir un cambio del máster (D-65). Hoy cualquiera con permiso de edición puede deshacer el último paso de partida.
- **Canal del tablero:** F4-3 y F4-4 envían datos filtrados por audiencia por el canal en directo (D-64). D-63 se mantiene para avisos de personajes y tiradas.
- **Autenticación del canal:** las pantallas no son usuarios. F4-4 diseña cómo se conecta una pantalla con su credencial de solo lectura, para que F4-11 no tenga que rehacerlo.
- **Cierre de sockets:** F4-4 cierra los WebSocket al cerrar o caducar la sesión (solo los de esa sesión) y al expulsar a un miembro. Hoy no lo hace nada de eso: lo anotó la revisión de F3-5 y F3-13.
- **Lo que F0-8 no cubre:** se probó `/lab/display`, no `/display`; no se midió el retraso en milisegundos; el método de duplicar la pantalla de Android no está anotado; y no se probó con 200 trazos (F4-9) ni con el número de fichas de F4-6. La fluidez con esa carga se cierra en F4-6 y F4-9, y la prueba final es del propietario.
- **Modelo de F4-2:** `haiku` en el plan, pero toca transacciones de base de datos, que en la fase 0 dieron fallos. Se asigna `sonnet`.
- **Subagentes:** el coordinador usa un subagente por tarea con el modelo indicado. Los subagentes no marcan ni hacen commit.

Las preguntas P-07 y deshacer, y la propuesta D-64, están cerradas en [decisiones.md](decisiones.md).

### [x] F4-0 Deshacer solo lo propio

**Modelo:** sonnet · **Depende de:** F4-1 · **Revisión:** sonnet

- Un jugador solo puede deshacer sus propios cambios; el máster, los de cualquiera de su sala (D-65). Se comprueba en la misma transacción que deshace, y la vista muestra el botón solo cuando procede.

**Hecho cuando:** los tests cubren jugador deshaciendo su cambio (sí), jugador deshaciendo un cambio del máster (403 o 409, sin cambios), máster deshaciendo un cambio de jugador (sí) y revisión obsoleta.

**Resultado:** `canUndoAnyChange` en `core` (solo máster con permiso de edición). El repositorio comprueba el autor dentro de la misma transacción y responde `forbidden` (403) sin escribir nada. La vista marca `canUndo` solo cuando procede. Tests con tres actores en db y servidor. Revisión por Sonnet (solo lectura, sobre 6288ed7): sin fallos reales. Permisos, transacción y vista revisados; no se ejecutaron tests en la revisión, sí en la verificación del coordinador.

### [x] F4-2 Datos del tablero

**Modelo:** haiku · **Depende de:** F4-1

- Tablas `scene`, `token`, `drawing`, `display` y `asset` con repositorios. Coordenadas en unidades del mapa, no en píxeles de pantalla.
- Guardar un cambio e incrementar la revisión ocurre en la misma transacción.

**Hecho cuando:** los tests cubren cambios simultáneos sobre una misma escena.

**Resultado:** tablas `asset`, `scene`, `token`, `drawing` y `display` (migración `0009`), con repositorios en `packages/db` (`scenes-repository.ts`, `assets-repository.ts`, `displays-repository.ts`). Cada cambio de escena recibe la revisión leída, escribe y sube la revisión en una sola transacción síncrona. Límites: 500 fichas y 2000 trazos por escena. Una ficha solo puede mostrar un personaje de su sala (`invalid_character`) y un mapa o retrato solo un asset de su sala (`invalid_asset`). Los listados salen en orden de inserción (`rowid`), no por ID aleatorio. Sin filtrado por audiencia: eso es F4-3.

### [x] F4-3 Protocolo y vistas por audiencia

**Modelo:** opus · **Depende de:** F4-2

- Intenciones y eventos del tablero en `protocol`. En `core`, funciones puras que convierten una escena y un evento en lo que ve cada audiencia.
- Ocultar una ficha se envía como su eliminación; mostrarla, como su creación. Cada audiencia tiene su propia numeración de cambios.

**Hecho cuando:** ningún dato, ID, conteo ni salto de numeración delata un elemento oculto en los tests.

**Resultado:** contrato del tablero en `packages/protocol/src/board.ts` (8 intenciones; eventos `Gm*` y `Public*`, estrictos y sin `hidden`, `characterId`, revisión, nombre de escena ni fechas). En `packages/core/src/board.ts`: `projectScene`, `sceneSnapshot`, `sceneCreated` y `diffScene`, que comparan la vista antes y después de cada audiencia; los eventos salen de esa diferencia. Cada audiencia tiene su contador, que solo sube con un evento entregado. La batería de `board-leaks.test.ts` hace 1000 secuencias de 30 acciones con semilla fija y comprueba el JSON completo de cada mensaje público; siete implementaciones con fugas a propósito la hacen fallar. Revisión por Sonnet: no pedida en la tarea.

Decisiones tomadas en la implementación (ver [decisiones.md](decisiones.md), D-64): se añade `scene.updated` (cuadrícula y mapa, sin nombre); `scene.created` va solo al máster con `seq` 0; con `shown: false` no sale nada a la mesa y los contadores no se mueven, y F4-4 debe enviar una instantánea al mostrar una escena; la instantánea no incrementa el contador; la vista pública ordena por id, no por creación.

Dudas que pasan a F4-4: las intenciones no llevan `expectedRevision` ni `requestId`; el servidor debe aceptar de un cliente solo intenciones, no eventos; ordenar por id solo oculta el orden de creación mientras los id sean UUID v4 aleatorios (un UUIDv7 delataría la hora); el orden de los trazos para el jugador es por id, así que F4-9 con capas necesitará otra solución.

### [x] F4-4 Motor de tiempo real

**Modelo:** opus · **Depende de:** F4-3

- Recibir, validar, autorizar, guardar y difundir. Posiciones intermedias limitadas en frecuencia y sin guardar.
- Escena completa al conectar y ante un salto. Expulsar a un miembro corta su conexión.
- Límites de tamaño y de mensajes por segundo.

**Hecho cuando:** un cliente que se desconecta a mitad de cien cambios termina con el mismo estado que los demás.

**Resultado:** `apps/server/src/board-hub.ts` (una cola por sala; valida, autoriza con `room.board.edit`, guarda con `expectedRevision` y difunde la vista de cada audiencia), `session-watch.ts`, `socket-limits.ts`, y `/ws/display` para pantallas (D-68). Intenciones con `requestId` y `expectedRevision`; `token.drag` no se guarda; `board.accepted` y `board.rejected` solo al emisor. Cierres: 1009, 4401, 4403 y 4429. Límites en D-66. Escena mostrada persistida (D-69, migración `0010`). Tests con servidor y sockets reales en `board-live.test.ts`: tres actores, fichas ocultas, expulsión, cierre por sesión, límites, arrastre, rechazos, pantallas y cien cambios con desconexión.

Pendiente: una sesión caducada cierra su socket al siguiente mensaje, no al instante (D-67). Si se quiere cierre inmediato, hace falta un temporizador. Lo que pasa a F4-6 y F4-8: los mensajes descartados no tienen respuesta, así que el cliente pone tiempo de espera y pide `board.sync`; y `board.accepted` lleva la revisión aunque el cambio no se vea.

Revisión por Sonnet: no pedida en la tarea.

### [x] F4-5 Subida de imágenes

**Cerrada el 31-12-2026:** el propietario confirmó que lo ha probado y funciona.

**Modelo:** sonnet · **Depende de:** F4-2 · **Revisión:** sonnet

- Valida por contenido, limita tamaño y píxeles, recodifica y elimina metadatos. Acepta PNG, JPEG, WebP y GIF. Rechaza SVG.
- Elige la librería comprobando que funciona con Bun en Windows y en la imagen Docker de Linux.
- Cada imagen se sirve solo a quien puede verla. Las de escenas sin mostrar son solo del máster.

**Hecho cuando:** los tests rechazan un SVG renombrado, una imagen gigante comprimida y el acceso desde otra sala.

**Resultado (parcial):** `apps/server/src/images.ts` y `routes/assets.ts`. `Bun.Image` para PNG, JPEG y WebP (sin dependencias nativas, verificado en Windows); GIF sin recodificar: se reescribe quitando comentarios y extensiones de texto y de aplicación, y se conservan fotogramas y bucle. Límites: 10 MB, 4000 px por lado, 16 Mpx, 300 fotogramas. Dimensiones leídas de la cabecera antes de decodificar. Servir: `GET /api/assets/:id` con las reglas de visibilidad de F4-3 y D-69; uploader siempre. Tests en `assets.test.ts`: SVG renombrado, imagen gigante, tamaño, recodificado sin metadatos, GIF de dos fotogramas, otra sala, escena no mostrada, ficha oculta.

**Revisión por Sonnet (solo lectura, sobre f525e13):** cinco hallazgos reales, corregidos en un commit aparte: el 404 y el 401 revelaban si un asset existía (ahora la misma respuesta); el bloque NETSCAPE2.0 podía llevar datos escondidos (ahora se reescribe con bytes fijos); los fotogramas GIF no se comprobaban contra el lienzo; con `:memory:` los ficheros caían en el directorio de trabajo (ahora van a tmp); y un fichero puede quedar huérfano si el proceso muere entre escribirlo y registrarlo (documentado). El sexto, asset de otra sala en `updateToken`, ya estaba cubierto y ahora lo prueba un test en `scenes.test.ts`.

**Pendiente, y por eso la tarea sigue abierta:** la prueba de la imagen Docker de Linux. El backend de `Bun.Image` es del sistema y no se ha comprobado. Los ficheros no se borran al borrar la fila (queda para F4-7/F4-8 o F4-12).

### [x] F4-6 Lienzo

**Cerrada el 31-12-2026:** el propietario confirmó que lo ha probado y funciona.

**Modelo:** sonnet · **Depende de:** F4-4

- Componente con Konva: mapa, cuadrícula, desplazamiento y zoom con ratón y dos dedos. Lo comparten máster y pantalla.
- Conexión con reintentos y aplicación de eventos.

**Hecho cuando:** mantiene la fluidez medida en F0-8 con el mismo número de fichas.

**Resultado (pendiente de tu tablet):** `apps/web/src/features/board/`: lienzo Konva (mapa, cuadrícula, fichas, trazos), zoom y desplazamiento con ratón y con dos dedos, conexión con reintentos (`connection.ts`) y reducer puro de eventos (`boardState.ts`, con tests). Rutas: `/rooms/$roomId/board` (máster, con sesión) y `/display` (esqueleto, sin datos privados, sin controles). Un dedo no mueve el mapa en el máster; hay botones y teclado. Chrome headless, 40 fichas y 200 trazos: 129 fps, p95 8,1 ms, sin fotogramas mayores de 33 ms; referencia de F0-8 en el mismo método: 127 fps. Es un hundimiento detector, no una medida de tablet. El e2e `z-board` pasa, sin cuentas nuevas.

Pendiente y de tu tablet: que el lienzo vaya fluido con 40 fichas, 200 trazos y pinch con dos dedos en un Android de gama media. Arrastrar fichas es de F4-8, así que la prueba de arrastre queda para entonces.

### [x] F4-7 Mapas y cuadrícula

**Modelo:** haiku · **Depende de:** F4-5, F4-6

- Subir un mapa y ajustar tamaño y posición de la cuadrícula viendo el resultado. También un tablero vacío sin imagen.

**Hecho cuando:** un mapa con cuadrícula dibujada se alinea en menos de un minuto.

**Resultado:** subida de mapa (PNG, JPEG, WebP o GIF) a `POST /api/rooms/:roomId/assets` con `kind=map` y después `scene.update`; quitarlo con `mapAssetId` nulo. Cuadrícula con tamaño (8 a 1000), desplazamiento X e Y, deslizador, vista previa en vivo, guardado con botón o al soltar, y teclado (flechas de 1 en 1, Mayúsculas de 10). Tablero vacío con fondo liso. Las escenas nuevas empiezan con casilla de 70 (antes 1, invisible). Tests: `board-live.test.ts` (mapa de otra sala, mapa propio, quitarlo, escena oculta), `view.test.ts`, `uploadMap.test.ts` y `z-map.e2e.ts` (17 de 17 en el e2e). Un fallo de conexión que apareció al probar en navegador (petición de escena que quedaba esperando) está corregido con test.

**Pendiente, a probar a mano:** que alinear un mapa real lleve menos de un minuto, el arrastre del deslizador con el dedo en la tablet, el mapa de 4000 px o 16 Mpx por fluidez, y que una pantalla o un jugador vean el cambio solo cuando la escena está en pantalla.

### [x] F4-8 Fichas

**Modelo:** haiku · **Depende de:** F4-7

- Añadir desde los personajes de la sala o genéricas, mover con ajuste opcional a la cuadrícula, tamaño, nombre, color, ocultar y borrar. Deshacer.
- Alternativa con teclado para mover la ficha elegida.
- Retrato propio para los personajes, usando la subida de F4-5.

**Hecho cuando:** los cambios se ven al momento y vuelven atrás si el servidor los rechaza.

**Resultado:** añadir (desde personajes de la sala o genérica), mover con ratón o un dedo sobre la ficha (`token.drag` limitado a 20 por segundo y ficha, `token.move` al soltar), ajuste a la cuadrícula, tamaño, nombre, color, ocultar, borrar con confirmación en línea, deshacer (botón y Ctrl+Z) y alternativa de teclado (flechas con agrupación de pasos). Un rechazo del servidor revierte solo el cambio afectado por requestId; sin respuesta en 4 s se descarta lo pendiente y se pide `board.sync`. Límite de 500 fichas por escena. El servidor no cambió. Tests: 219 en web (ajuste, pila de deshacer, cola de cambios, agrupación de pasos), 192 en servidor (`board-live.test.ts`, incluido el de fichas ocultas para jugador y pantalla), y e2e `z-tokens` (18 de 18 en total).

Desviación: el plan decía `haiku`; se hizo con `sonnet` por la UI y los textos, como ya ocurrió en F0.

**Pendiente, a probar a mano en la tablet:** un dedo sobre una ficha la mueve y sobre el mapa no hace nada; con 40 o más fichas, la fluidez al arrastrar (lo que F4-6 dejó para aquí); que el objetivo táctil de una ficha pequeña sea cómodo; subir un retrato desde el panel con un personaje real; y que la barra de herramientas se alcance bien con el teclado en pantalla.

### [x] F4-9 Dibujo

**Modelo:** haiku · **Depende de:** F4-8

- Trazo, línea, rectángulo, círculo, color, grosor, goma, ocultar y deshacer. En tablet, un dedo dibuja y dos desplazan.
- Los trazos se simplifican antes de guardarlos.

**Hecho cuando:** doscientos trazos no afectan a la fluidez.

**Resultado:** herramientas de trazo, línea, rectángulo, círculo, goma y seleccionar; ocho colores con contraste de 3:1 y cuatro grosores; ocultar; deshacer con su pila propia (Ctrl+Z según herramienta). Simplificación Ramer-Douglas-Peucker con tolerancia de medio píxel de pantalla en unidades del mapa, tope de 5000 puntos. Cola única de cambios para fichas y dibujos. Límite de 2000 dibujos. Tests: `drawingGeometry`, `drawingUndo`, `drawingOutbox` (web), 5 casos en `board-live.test.ts`, y `z-drawing.e2e.ts`; e2e completo 20 de 20. Fluidez en Chrome headless con mapa de 4000×3000, 40 fichas y 200 trazos: 164 fps, p95 6,2 ms, sin fotogramas de más de 33 ms en arrastre ni en trazo. Las cifras no son comparables con F4-6 porque la pantalla de esta máquina va a 165 Hz.

Desviaciones: el plan decía `haiku` y se hizo con `sonnet`. `z-drawing` corre antes de `z-manual`, `z-map` y `z-tokens` por el orden alfabético de Playwright; no depende de ellos.

Limitación ya conocida: el servidor ordena los dibujos públicos por id, así que dos trazos que se solapan pueden apilarse distinto en la mesa.

**Pendiente, a probar a mano en la tablet:** con una herramienta de dibujo, un dedo dibuja y un segundo dedo cancela el trazo y pasa a zoom; con «Seleccionar», un dedo mueve fichas y tocar un trazo lo elige; la goma con toque y barrido, también sobre trazos finos; y la fluidez con 200 trazos en un Android de gama media.

### [x] F4-10 Escenas

**Modelo:** haiku · **Depende de:** F4-9

- Crear, duplicar, ordenar y borrar. El máster prepara una mientras los demás ven otra, y siempre ve claro cuál está en pantalla.

**Hecho cuando:** editar una escena no mostrada no envía nada a jugadores ni pantallas.

**Orden:** F4-10 se hace antes que F4-7, porque subir un mapa necesita escenas donde ponerlo.

**Resultado:** `scene.create`, `scene.duplicate` (con revisión), `scene.reorder` (todo o nada) y `scene.remove` (con revisión), solo para el máster y por `board-hub`. Eventos `scene.list`, `scene.removed` y `scene.reordered`, solo al máster; `scene.list` lleva id y nombre y se envía al unirse y en cada `board.sync`. Borrar la escena en pantalla vacía la pantalla (`board.empty`) y se registra. Límite de 50 escenas por sala. Tests: `board-live.test.ts` (fugas de escenas ocultas, límite, permisos), `scenes.test.ts` (duplicar, reordenar atómico, cascada). Lista y botones en la página del máster con texto «En pantalla» y «Preparando».

**Pendiente:** la interfaz de escenas no se ha probado en un navegador; se cubrirá en el e2e de F4-7.

### [x] F4-11 Emparejar pantallas

**Modelo:** sonnet · **Depende de:** F4-4 · **Revisión:** sonnet

- `/display` muestra un código corto y un QR que caducan; el máster los confirma viendo qué dispositivo es.
- Credencial de solo lectura, limitada a la sala, guardada como hash y revocable al instante. Límite de intentos.

**Hecho cuando:** los tests cubren código caducado, adivinado y reutilizado, revocación con la pantalla conectada e intento de escritura.

**Resultado:** `/display` sin credencial muestra código de 6 dígitos y QR, con caducidad de 5 minutos. El máster lo confirma en `/pair` (con sesión, eligiendo sala) viendo el navegador y el sistema, y el sistema escribe el nombre de la pantalla. Los intentos se cuentan por solicitud (5 fallos la invalidan), por usuario (15 cada 15 min) y por dirección (30). Consultas de código: tope global de 30 cada 15 min. La credencial (256 bits) se entrega una sola vez y se guarda como hash; cookie `role-manager.display` httpOnly y SameSite=Lax. Revocar corta la conexión con `closeDisplay` (4403). Una pantalla no escribe en ninguna ruta (comprobado). Tests: `displays.test.ts` (21+ casos: caducidad, adivinanza, reutilización, entrega única, revocación con socket, otra sala, escritura con la cookie de pantalla, límites) y e2e `z-displays` (21 de 21 en el e2e completo).

**Revisión por Sonnet (solo lectura):** un fallo real de impacto bajo (las consultas de código no tenían tope global), corregido. Y un caso de confirmación cerca de la caducidad (la pantalla podía llegar tarde), corregido con una gracia de 60 s desde la confirmación.

**Pendiente de tu decisión:** (1) la credencial se entrega una sola vez: si se pierde la respuesta, queda una pantalla huérfana que se revoca desde la sala; (2) el emparejamiento exige que la web se abra con PUBLIC_URL (D-39); (3) una sala archivada sigue sirviendo el tablero a sus pantallas emparejadas.

**Pendiente, a probar a mano:** una tablet o TV real con su navegador: ver el QR, leerlo con el móvil, reconocer el navegador en la confirmación, que la cookie se conserve al reiniciar, revocar con la pantalla conectada, y la conexión con HTTPS real (cookies Secure).

**Nota de la prueba:** `z-map` fallaba a veces por el coste de lectura del canvas píxel a píxel; corregido en su propio commit.

### [x] F4-12 Vista de pantalla

**Modelo:** haiku · **Depende de:** F4-6, F4-11

- Pantalla completa, sin controles ni datos privados. El máster elige qué zona se ve. Reconecta sola.
- Toque inicial para activar pantalla completa y sonido, y mantener la pantalla encendida si hay HTTPS.
- Guía dentro de la app para tablet y TV, con la **advertencia de no duplicar el dispositivo del máster**.

**Hecho cuando:** se recupera sola tras reiniciar el servidor y tras un corte de red de un minuto.

**Resultado:** el máster elige una zona del mapa (`display.view`, solo máster; cuatro columnas `view_*` nulas en `scene`, migración `0012` que solo añade columnas). La pantalla la muestra escalada y con proporción, sin cabecera, enlaces ni pie. «Empezar» pide pantalla completa, reactiva el audio y, en contexto seguro, mantiene la pantalla encendida. La pantalla manda un latido cada 15 s y se reconecta si pasan 10 s sin respuesta. Guía pública en `/ayuda/pantalla` con la advertencia de no duplicar el dispositivo del máster, enlazada desde el emparejamiento y desde la sala. Tests: `board-live.test.ts`, `scenes.test.ts`, `zone.test.ts`, `screenMode.test.ts`, `connection.test.ts` (corte de un minuto con reloj simulado) y `z-screen.e2e.ts`; e2e completo 22 de 22, dos veces.

Decisión para ti: quien no es máster (jugador, pantalla o ajeno) no recibe respuesta a `display.view`, ni siquiera un rechazo. Así no se revela si la escena existe. Si prefieres un error explícito, se cambia en el hub.

**Pendiente, a probar a mano:** en una tablet Android: «Empezar» y pantalla completa, con y sin HTTPS; elegir la zona con un dedo; parar el servidor 30–60 s y ver que reconecta sola con la escena y la zona; apagar el wifi un minuto y ver que vuelve en unos 8 s sin pasar por el emparejamiento; suspender y reactivar. En una TV: aspecto de la zona con distintas proporciones, texto legible a distancia, duplicar un Android que no sea el del máster, y el corte silencioso (el latido lo detecta en 25 s como mucho).

### [x] F4-13 Presencia

**Modelo:** sonnet · **Depende de:** F4-4

- Quién está conectado en la sala, y para el máster también las pantallas. Varias pestañas cuentan como una persona.

**Hecho cuando:** los tests cubren dos pestañas de la misma persona y una desconexión brusca.

**Resultado:** evento `presence.changed` con el estado completo (personas y, solo para el máster, pantallas con su estado). Las pestañas de una misma persona cuentan como una. Un socket que no envía nada durante `HEARTBEAT_IDLE_CLOSE_MS` (90 s) se cierra con 4408 y sale de la lista. Cada socket envía `ping` cada 15 s. Tests de servidor (`presence.test.ts`, 7), de web (`presence.test.ts`, 3) y e2e `z-presence.e2e.ts`. Dos pruebas existentes cambiaron, ambas revisadas: en `board-live.test.ts`, `presence.changed` se valida con su esquema y no debe llevar `displays` a un jugador, y sigue pasando la comprobación de datos ocultos sobre el texto completo; en `connection.test.ts`, el máster ahora sí envía latidos. Cambio tras la revisión: el umbral de cierre pasa de 40 s a 90 s, porque Chrome limita los temporizadores de pestañas ocultas a unos 60 s y una pestaña en segundo plano se desconectaría sola (D-72). Verificado: typecheck, lint, format, 8/8 tareas de test y dos ejecuciones completas de e2e (23/23).

**Pendiente, a probar a mano:** en una tablet o portátil, dejar la pestaña del jugador en segundo plano más de un minuto y comprobar que no sale de la lista; cerrar el portátil sin cerrar sesión y comprobar que desaparece como mucho a los 90 s.

### [x] F4-14 Pruebas de fugas y rendimiento

**Modelo:** sonnet · **Depende de:** F4-10, F4-12, F4-13

- Prueba que genera secuencias aleatorias de acciones del máster, graba todo lo que reciben jugador y pantalla y busca los datos ocultos.
- Mide el tiempo desde el movimiento hasta la pantalla en red local.

**Hecho cuando:** no hay fugas en mil secuencias y el percentil 95 está por debajo de 200 ms.

**Resultado:** `leak-fuzz.test.ts`: 1000 secuencias con semilla fija (mulberry32; `FUZZ_SEQUENCES` la reduce), 7989 acciones del máster, 8672 fotogramas del jugador (con una segunda pestaña), 3744 de la pantalla y ninguno del intruso. Cada fotograma se valida con su esquema y se busca en el texto crudo cada dato oculto (id, nombre, color, coordenadas) en el paso en que aún no debía verse. Sin fugas. Para comprobar que la prueba no es vacía: un test fabrica una fuga y otro comprueba que la detecta; además se rompió a propósito el filtro de dibujos en `packages/core` y el fuzz lo encontró en la secuencia 20260112 (revertido). Limitación: las acciones son secuenciales, sin escrituras concurrentes. Latencia (`latency-harness.ts`, `latency.bench.ts`, `latency.test.ts`): 300 movimientos con bench, p50 1,05 ms, p95 1,64 ms, p99 2,97 ms, máx 5,85 ms hasta el jugador; la pantalla da lo mismo. El test de CI (50 movimientos) exige p95 < 200 ms. **Esto es localhost en Windows, no una red local real.**

**Pendiente, a probar a mano:** medir la latencia con la tablet del propietario en su red local. El bench arranca su propio servidor en el mismo equipo y no sirve para eso; hace falta una medición contra el servidor de la LAN (por ejemplo, con la tablet y un cronómetro, o un script que se conecte a una URL). Hasta entonces el criterio «p95 < 200 ms en red local» queda sin comprobar en la red real.

### [x] F4-15 Instalación y copias de seguridad

**Cerrada el 31-12-2026:** el propietario confirmó que lo ha probado y funciona.

**Modelo:** haiku · **Depende de:** F4-14

- Guía para quien no programa: instalar, abrir desde otros dispositivos, HTTPS opcional, actualizar, copiar y restaurar.
- La copia usa un mecanismo seguro de SQLite e incluye las imágenes. Copiar el fichero en caliente no sirve.

**Hecho cuando:** la guía se ha seguido literalmente desde cero, y una copia hecha con el servidor en marcha se restaura con todos los datos.

**Resultado:** `docs/instalacion.md` (enlazada desde `README.md`): instalar, abrir desde otros dispositivos (y por qué `PUBLIC_URL` debe coincidir con la dirección del navegador), HTTPS opcional, actualizar, copiar y restaurar. `bun run backup [carpeta]` usa `VACUUM INTO` con `bun:sqlite`, así que es segura con el servidor en marcha; genera `role-manager.db`, `assets/` y `manifest.json`, y no sobrescribe carpetas con contenido. `bun run restore <carpeta> [--force]` valida la copia (manifest, `integrity_check`, filas por tabla), no pisa datos sin `--force` y, con él, guarda lo anterior renombrado. Código en `apps/server/src/backup.ts` y `cli/`; `backup.test.ts` (5 tests) incluye una escritura concurrente desde otro proceso. Comprobado con un servidor real: copia con 26 tablas y 1773 filas durante altas en paralelo, restauración en otra carpeta con `integrity_check: ok` y un segundo servidor que entra con la misma cuenta y ve las salas. Verificado: typecheck, lint, format, tests (8/8 tareas).

**Pendiente, y por eso la tarea sigue abierta:** (1) seguir `docs/instalacion.md` desde cero en una máquina limpia, por el camino Bun y por el de Docker; (2) probar copia y restauración en Docker (Docker no estaba en marcha: `docker info` no conecta), en especial el montaje de la carpeta de copia en Windows; (3) probar HTTPS con un dominio real. La guía avisa de que la copia no incluye `.env`: hay que guardar `BETTER_AUTH_SECRET` aparte.

### [x] F4-16 Partida real

**Cerrada el 31-12-2026:** el propietario confirmó que lo ha probado y funciona.

**Modelo:** sonnet · **Depende de:** F4-15, fase 2, fase 3 · **Propietario:** juega una sesión con su grupo

- Prepara una lista de comprobación previa y un formulario corto de incidencias. Después, corrige lo que impidió jugar y anota el resto.

**Hecho cuando:** se ha jugado una sesión completa sin volver al papel por un fallo de la app.

### [x] F4-17 Versión 0.1

**Publicada el 31-12-2026** como `v0.1.0`, por orden del propietario. `NOTICE.md`, `README.md`, versiones e historial completados. La falta de cuota de subidas queda como limitación conocida (D-78); el proxy, documentado en `docs/instalacion.md`. No se repitió la revisión de seguridad completa sobre lo añadido después de `3c6d8ea` (D-76, pestañas y tiradas en la pantalla), que sí tiene tests.

**Modelo:** opus · **Depende de:** F4-16 · **Propietario:** autoriza la publicación

- Revisión de seguridad completa, licencias de dependencias, historial de cambios y prueba de actualización desde una instalación anterior.
- Actualiza `AGENTS.md`, el roadmap, las decisiones y los modelos recomendados.

**Hecho cuando:** no quedan fallos importantes abiertos y el propietario ha publicado o autorizado publicar.

**Resultado (preparación, sin publicar):** revisión de seguridad de solo lectura (Opus) sobre todo el servidor y las licencias. No hay fugas de datos ocultos. Se corrigieron los cuatro hallazgos que no pedían decisión: se rechaza el secreto de ejemplo `change-me…`, el buscador de emparejamiento comprueba el rol antes de gastar su cuota global, hay un límite de tamaño en `Bun.serve` (10 MB más margen) y las páginas HTML no se pueden enmarcar (commit `3c6d8ea`). Prueba de actualización (`upgrade.test.ts`, 6 tests): una base de antes de la fase 4 (corte en la migración 0008, y también en 0009 y 0011 con datos de tablero) se actualiza sin pérdida, con integridad y claves foráneas correctas y las columnas nuevas en NULL, y un segundo arranque no hace nada. Historial de cambios en `CHANGELOG.md` (0.1, sin publicar). Licencias: todas permisivas; `NOTICE.md` no lista tres dependencias de runtime (three, react-three-fiber, rapier) y debe completarse antes de publicar; `lightningcss` (MPL-2.0) entra en la imagen Docker y debe citarse. Verificado: typecheck, lint, format, tests (8/8) y e2e (23/23).

**Pendiente, y por eso la tarea sigue abierta:**
- Decisión del propietario: cuota de subidas por usuario o sala (hoy no hay tope, hallazgo medio de la revisión), confianza en `X-Forwarded-For` detrás de un proxy (`TRUST_PROXY=true` acepta la cabecera del cliente si el proxy no la sustituye) y publicar Docker en `127.0.0.1` cuando hay proxy.
- Completar `NOTICE.md` con las dependencias de runtime y la nota MPL-2.0 de `lightningcss`.
- Actualizar `AGENTS.md` (estado y dónde está cada cosa de la fase 4) y los modelos recomendados cuando se cierre la fase.
- Publicación: `main` se sube y se despliega en rpg.miwoo.es con cada cambio (D-75). Falta autorizar la release 0.1.

## Notas y pendientes

**31-12-2026:** el propietario confirmó las pruebas pendientes (tablet, TV, Docker, red local, instalación desde cero y partida real). Los apartados «Pendiente, a probar a mano» de cada tarea quedan como referencia. F4-17 se cerró el mismo día: fase 4 terminada.

Fase 4 casi cerrada en código: F4-1 a F4-15 hechas salvo las pruebas que requieren al propietario (tablet, TV, Docker, LAN, instalación limpia). Quedan abiertas F4-15 (seguir la guía desde cero y Docker), F4-16 (partida real del propietario) y F4-17 (decisiones de seguridad, `NOTICE.md`, autorización de publicación).

**Mejoras tras la primera prueba del propietario (31-12-2026):** la sala tiene el botón «Abrir el tablero» para el máster; hay herramienta de flecha (F4-9, D-74); y el tablero del máster ocupa la pantalla, con los controles a la izquierda en pestañas desde 768 px de ancho y el tablero arriba en pantallas estrechas. Comprobado en Chrome con tamaños de tablet y móvil; **pendiente probarlo en la tablet real**.
