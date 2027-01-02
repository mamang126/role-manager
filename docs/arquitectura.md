# Arquitectura

Diseño previsto; las pruebas técnicas de la fase 0 lo validan antes de construir encima.

## Stack

| Área                             | Elección                                                             |
| -------------------------------- | -------------------------------------------------------------------- |
| Runtime, paquetes y herramientas | Bun 1.5 o posterior: `bun test`, `bun check`, `bun lint` y `bun fmt` |
| Monorepo                         | Turborepo con workspaces de Bun                                      |
| Web                              | Vite, React, TanStack Router y TanStack Query                        |
| Interfaz                         | shadcn/ui y Tailwind                                                 |
| Servidor                         | Hono sobre Bun: API, WebSockets y ficheros estáticos                 |
| Lienzo del tablero               | Konva con `react-konva`                                              |
| Datos                            | Drizzle sobre SQLite (`bun:sqlite`)                                  |
| Autenticación                    | Better Auth con su adaptador de Drizzle                              |
| Validación                       | Zod                                                                  |
| Pruebas de extremo a extremo     | Playwright                                                           |

Las versiones se fijan al crear el proyecto.

## Monorepo

```text
apps/
  web/            SPA de React: interfaz de usuarios, máster y pantalla
  server/         Hono: API, autenticación, WebSockets y ficheros
packages/
  core/           Lógica de dominio y permisos, sin dependencias de framework
  db/             Esquema, migraciones y repositorios
  protocol/       Mensajes de tiempo real, validados con Zod
  game-system/    Contrato que implementa cada sistema de juego
  system-dnd5e/   Reglas, contenido y asistente de D&D 5e
  ui/             Componentes shadcn compartidos
  config/         Configuración común de TypeScript, lint y formato
```

`core`, `game-system` y los paquetes `system-*` no importan React, Hono ni Drizzle. Así las reglas se prueban sin levantar nada.

## Proceso único

```text
Móvil / tablet / TV
        │ HTTP y WebSocket
        ▼
   apps/server ── packages/db ── SQLite
        └── sirve la compilación de apps/web
```

- Un solo proceso, un solo puerto y una sola imagen Docker. Un cambio hecho por la API se difunde al tablero sin llamadas entre servicios.
- En desarrollo, Vite sirve la web y redirige `/api` y `/ws` al servidor.
- La web consume la API con el cliente tipado de Hono.
- No hay SSR: toda la aplicación va tras un inicio de sesión y no necesita SEO.
- Escalar a varias instancias queda fuera de alcance.

## Base de datos

El MVP usa **solo SQLite**, en modo WAL. PostgreSQL llega en la fase 6.

Drizzle define las tablas con funciones distintas por dialecto (`sqliteTable` y `pgTable`), así que añadirlo supondrá un segundo esquema con sus migraciones. Para que ese paso sea acotado:

- Drizzle solo se usa dentro de `packages/db`, detrás de repositorios asíncronos.
- IDs generados en la aplicación, fechas en UTC y JSON validado con Zod.
- Las funciones exclusivas de SQLite, como la búsqueda FTS5, quedan aisladas en su adaptador.
- Los tests de repositorio se escriben de forma que puedan ejecutarse contra otro motor.

### Entidades principales

| Entidad                      | Notas                                                                   |
| ---------------------------- | ----------------------------------------------------------------------- |
| `user`, `session`, `account` | Gestionadas por Better Auth                                             |
| `room`                       | Incluye `systemId` y versión del sistema                                |
| `room_member`                | Usuario, sala y rol                                                     |
| `invitation`                 | Hash del token, caducidad y usos                                        |
| `character`                  | Propietario, sala opcional, `systemId`, `schemaVersion` y datos en JSON |
| `scene`                      | Mapa, cuadrícula y número de revisión                                   |
| `token`                      | Posición, tamaño, visibilidad y personaje opcional                      |
| `drawing`                    | Trazo o forma, y visibilidad                                            |
| `display`                    | Pantalla emparejada; revocable                                          |
| `roll`                       | Tirada: fórmula, resultado, autor y visibilidad                         |
| `combat`                     | Combate de la sala en JSON: turnos, vida y la ficha de cada criatura    |
| `asset`                      | Imágenes y GIF subidos; el archivo va a disco                           |

Los datos del personaje van en JSON porque cambian por sistema. `schemaVersion` permite migrarlos cuando el sistema evoluciona.

## Sistemas de juego

Cada sistema implementa el contrato de `game-system`:

- esquema de los datos del personaje y sus migraciones;
- pasos del asistente de creación, con ayudas y recomendaciones;
- cálculo de valores derivados, con el desglose de cada número;
- acciones que se pueden tirar;
- contenido del manual;
- licencia y atribución.

La interfaz de la hoja puede ser específica de cada sistema. No intentamos un formato universal hasta tener un segundo sistema real: diseñarlo con un solo ejemplo saldría mal.

## Contenido del manual

1. La fuente es el [SRD 5.2.1 oficial en español](https://media.dndbeyond.com/compendium-images/srd/5.2/SP_SRD_CC_v5.2.1.pdf), publicado bajo CC-BY-4.0.
2. Un script lo convierte en datos estructurados versionados en el repositorio, con una revisión manual.
3. Cada entrada tiene un ID estable en inglés y textos por idioma. Las hojas guardan IDs, nunca nombres traducidos.
4. La aplicación muestra el texto de atribución copiado literalmente del aviso legal del PDF e indica que el contenido se ha adaptado.

Existe una [conversión a Markdown de terceros](https://github.com/alex3rq/dnd-srd-markdown-espanol) que puede ahorrar trabajo; hay que revisar su licencia y fidelidad antes de usarla.

## Tiempo real

El servidor manda:

1. El máster envía una **intención** (`token.move`).
2. El servidor valida el mensaje y el permiso, guarda el cambio e incrementa la revisión de la escena.
3. Difunde el **evento** a cada audiencia.

- La interfaz del máster se actualiza al momento y se corrige si el servidor rechaza la acción.
- Al arrastrar, las posiciones intermedias se difunden con frecuencia limitada y no se guardan; solo se guarda la final.
- Al reconectar, el cliente recibe la escena completa. Si detecta un salto de revisión, la pide de nuevo.

### Audiencias

El servidor construye una vista distinta para `gm`, `player` y `display`. El contenido oculto se elimina **antes de enviarlo**, no en el navegador. Tampoco debe filtrarse por conteos, IDs ni cambios de revisión.

La niebla de guerra tiene un matiz: si el cliente recibe la imagen completa del mapa, quien inspeccione la red la ve. En la fase 5 el servidor deberá enviar la imagen ya recortada o tapada.

### Acceso

- **Usuarios:** la cookie de sesión autentica también el WebSocket, que comparte origen con la web.
- **Pantallas:** muestran un código que el máster confirma. Reciben una credencial de solo lectura, limitada a esa sala y revocable.

## Pantalla y envío a la TV

La vista de pantalla es una página web (`/display`) sin controles ni secretos. Se usa de tres formas:

| Dispositivo            | Cómo                                                             |
| ---------------------- | ---------------------------------------------------------------- |
| Tablet Android         | Se abre `/display` en Chrome a pantalla completa                 |
| TV, desde un ordenador | Chrome abre `/display` y envía **solo esa pestaña**              |
| TV, desde Android      | Un móvil o tablet abre `/display` y duplica su pantalla en la TV |

**Cuidado:** duplicar el dispositivo con el que dirige el máster mostraría sus secretos en la TV. La duplicación se hace desde otro dispositivo, y la interfaz debe advertirlo.

Integrar un botón propio de Google Cast exige registrar un receptor con Google y publicarlo por HTTPS, lo que complica una instalación local. Se deja para la fase 7.

El navegador solo permite evitar que se apague la pantalla, o detectar que se agita el móvil, si la web va por HTTPS. En una red local sin certificado habrá que ajustar el dispositivo a mano; la guía de instalación explicará ambas opciones.

### Contenido

El servidor guarda qué muestra la pantalla: escena, imagen, pista o vídeo. La iniciativa y las tiradas se superponen.

Los vídeos de YouTube usan su reproductor incrustado. Se guarda solo el ID del vídeo, nunca HTML. Los navegadores suelen bloquear la reproducción automática con sonido, así que el emparejamiento incluirá un toque inicial en la pantalla. Sin Internet se muestra un aviso y se vuelve al tablero.

## Dados

La idea: **el móvil es la mano y la TV es la mesa**. El jugador desliza hacia arriba para lanzar, los dados ruedan en 3D y el resultado se explica solo.

### Experiencia

1. En la hoja, el jugador toca «Sigilo». Aparecen los dados que tocan, ya preparados.
2. Desliza para lanzarlos; la fuerza del gesto cambia la animación, nunca el resultado. Un botón hace lo mismo para quien no pueda usar gestos.
3. Los dados caen con sonido y una vibración corta, en unos dos segundos. Un toque los detiene al instante.
4. El total se desglosa: `14 (dado) + 3 (Destreza) + 2 (competencia) = 19`. Tocar cada parte abre su explicación.
5. Un 20 o un 1 natural en el d20 tiene su propia celebración visual.

Cada jugador elige el color de sus dados, y así se reconoce de quién es cada tirada. A partir de la fase 5, los dados lanzados desde el móvil ruedan por la TV; varios jugadores pueden tirar a la vez.

### Resultado

Las tiradas se generan **en el servidor**, con un generador criptográfico y un analizador de fórmulas propio, sin evaluar código. Cada una guarda su desglose, su visibilidad y una semilla para la animación, independiente del resultado.

La animación debe terminar en el número que decidió el servidor:

1. El cliente simula el lanzamiento completo antes de mostrarlo y averigua qué cara queda arriba.
2. Gira la numeración del dado para que en esa cara esté el resultado.
3. Reproduce la simulación grabada. El dado nunca se corrige a la vista.

El d4 se lee de otra forma y el d100 son dos d10; cada uno necesita su caso de prueba. El historial de los demás muestra el resultado cuando termina la animación, para no adelantarlo.

### Tecnología

`three` con `@react-three/fiber` y física de Rapier, cargados solo al abrir los dados para no lastrar el resto de la web. Todo se sirve desde la propia instancia, sin CDN.

`@3d-dice/dice-box-threejs` (MIT) resuelve algo parecido, pero no se publica desde 2022; sirve como referencia. Si no hay WebGL, el dispositivo es lento o el usuario pide menos movimiento, se usa una versión 2D con el mismo flujo.

### Tiradas ocultas

Solo las puede hacer el máster. Ni los jugadores ni la pantalla reciben nada, tampoco un aviso de que ha tirado. Si después la revela, se difunde como una tirada nueva.

## Seguridad

- Permisos centralizados en `core` y usados por la API y los WebSockets.
- Tokens de invitación y de pantalla guardados como hash.
- Límite de intentos en inicio de sesión, invitaciones y emparejamiento.
- Imágenes validadas por contenido, recodificadas y con tamaño máximo. Los GIF conservan su animación. No se acepta SVG.
- Comprobación de origen en el WebSocket.

## Pruebas

| Nivel             | Qué cubre                                                                |
| ----------------- | ------------------------------------------------------------------------ |
| Unitarias         | Reglas del sistema, permisos y protocolo                                 |
| Integración       | Repositorios contra SQLite y API                                         |
| Extremo a extremo | Registro, creación de personaje y tablero con máster y pantalla a la vez |

Los dados añaden dos: que la cara superior coincide siempre con el resultado, y que la distribución del servidor es uniforme.

La prueba más importante: ningún mensaje para `player` o `display` contiene datos ocultos.
