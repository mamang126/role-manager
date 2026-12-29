# Fase 0: Cimientos

Tareas pequeñas y en orden. Cada una termina con todo en verde y un commit. Reparto entre modelos y subagentes: [ejecucion.md](ejecucion.md).

## Cómo trabajar

1. Lee `AGENTS.md` y solo la tarea que toca. Consulta [arquitectura.md](arquitectura.md) si la tarea la enlaza.
2. Haz únicamente lo que pide la tarea. Lo que aparezca de más se anota al final de este documento.
3. **Consulta la documentación actual de cada librería antes de usarla.** Bun 1.5, Hono 5 y Vite 8 pueden ser más recientes que lo que recuerda el modelo.
4. Comprueba cada punto de «Hecho cuando» ejecutándolo, no leyendo el código.
5. Marca la tarea aquí y crea un commit en inglés, salvo que un coordinador te haya dicho que lo hace él.

**Para y pregunta al propietario si:** una librería no funciona con Bun, hay que cambiar una decisión aceptada, hace falta una dependencia que no está en la lista o algo exige publicar en un servicio externo.

## Versiones

Últimas publicadas el 29-12-2026. Fija versiones exactas al instalar.

| Paquete           | Versión | Nota                                                                                               |
| ----------------- | ------- | -------------------------------------------------------------------------------------------------- |
| Bun               | 1.5.0   | La máquina del propietario tenía la 1.4.3                                                          |
| React y React DOM | 19.3.x  | **No subir a 19.4:** `react-konva` 19.3.2 pide `^19.3.0` y `@react-three/fiber` 9.8.2 pide `<19.4` |
| Vite              | 8.4.6   |                                                                                                    |
| Hono              | 5.0.6   |                                                                                                    |
| TanStack Router   | 1.172.1 |                                                                                                    |
| Drizzle ORM       | 0.45.4  | Better Auth 1.7.32 admite `^0.45.2`                                                                |
| Better Auth       | 1.7.32  |                                                                                                    |
| react-konva       | 19.3.2  | Con Konva 10                                                                                       |

También se usan Turborepo, TanStack Query, Tailwind, shadcn/ui, Zod, i18next con `react-i18next`, `drizzle-kit` y Playwright, en su última versión estable compatible.

## Tareas

### [x] F0-1 Herramientas y repositorio

**Modelo:** haiku · **Depende de:** nada · **Propietario:** da el nombre del titular de la licencia

- Ejecuta `bun upgrade` y comprueba `bun --version`.
- `git init` con rama `main`. No crees el repositorio remoto: lo hará el propietario.
- `.gitignore` (dependencias, compilaciones, `.env`, `data/`, `.turbo/`) y `.gitattributes` con finales de línea LF.
- `LICENSE` con el texto MIT. Pregunta al propietario qué nombre poner como titular.
- `README.md` en la raíz: qué es, estado y enlace a `docs/`. `CONTRIBUTING.md` breve.

**Hecho cuando:** Bun es 1.5 o posterior y el primer commit incluye la documentación existente.

### [x] F0-2 Monorepo

**Modelo:** sonnet · **Depende de:** F0-1

- `package.json` raíz con workspaces `apps/*` y `packages/*` y la versión de Bun en `packageManager`.
- `packages/config` con el `tsconfig` base en modo estricto.
- `turbo.json` y scripts raíz: `dev`, `build`, `test`, `typecheck`, `lint`, `format` y `format:check`.
- Los paquetes internos se llaman `@role-manager/<nombre>`.

**Cuidado:** si existe un script llamado `lint`, `bun lint` ejecuta ese script y no el comando integrado. Un script `lint` que llame a `bun lint` se llamaría a sí mismo. Las notas de Bun 1.5 describen `--no-script` para forzar el integrado; confirma el uso exacto con `bun lint --help`.

**Hecho cuando:** los siete scripts funcionan desde la raíz en Windows, y un error de tipos o de lint introducido a propósito los hace fallar.

### [x] F0-3 Paquetes `core` y `protocol`

**Modelo:** haiku · **Depende de:** F0-2

- `core`: el tipo `Audience` (`gm`, `player`, `display`) y nada más.
- `protocol`: esquemas Zod de los mensajes `ping` y `pong`, con una versión de protocolo, y una función que analiza un mensaje entrante sin lanzar excepciones.

**Hecho cuando:** los tests cubren un mensaje válido, uno desconocido y un JSON roto.

### [x] F0-4 Base de datos

**Modelo:** haiku · **Depende de:** F0-2

Ver [arquitectura.md](arquitectura.md#base-de-datos).

- `packages/db` con Drizzle y `bun:sqlite`: modo WAL y claves foráneas activadas.
- Tabla de ejemplo `instance_setting` (clave, valor JSON, fecha de cambio), con su migración generada.
- Repositorio asíncrono con interfaz propia. El paquete no exporta nada de Drizzle, salvo lo que necesite Better Auth en F0-7.
- Las migraciones se aplican al arrancar el servidor.

**Hecho cuando:** los tests crean una base temporal, la migran, y guardan y leen un ajuste.

### [x] F0-5 Servidor

**Modelo:** sonnet · **Depende de:** F0-3, F0-4

- `apps/server` con Hono. Una función `createApp(deps)` separada del arranque, para poder probarla.
- Variables de entorno validadas con Zod: `PORT`, `DATABASE_PATH`, `PUBLIC_URL` y `BETTER_AUTH_SECRET`. Incluye `.env.example`.
- `GET /api/health` responde el estado y comprueba la base de datos.
- `/ws` contesta `pong` a `ping`, usando `protocol`, y rechaza orígenes ajenos.
- Sirve la compilación de la web. Una ruta desconocida devuelve la SPA, pero si empieza por `/api` devuelve un 404 en JSON.

**Hecho cuando:** hay tests de las rutas anteriores y de un WebSocket real.

### [x] F0-6 Web

**Modelo:** sonnet · **Depende de:** F0-5

- `apps/web` con Vite, React, TanStack Router y TanStack Query. Vite redirige `/api` y `/ws` al servidor.
- `packages/ui` con Tailwind, shadcn/ui y un botón de ejemplo. Tema claro y oscuro.
- i18next con los textos en `es`, tipados. Ningún texto visible en los componentes.
- Página de inicio que muestra el estado de la API y del WebSocket, con reconexión automática.

**Hecho cuando:** `bun run dev` levanta todo, la página muestra ambos estados en verde, y se recupera sola al reiniciar el servidor.

### [x] F0-7 Prueba técnica: autenticación en un solo proceso

**Modelo:** sonnet · **Depende de:** F0-6

- Better Auth montado en Hono, con email y contraseña y sus tablas migradas.
- El WebSocket identifica al usuario por la cookie de sesión y rechaza conexiones sin ella, salvo el `ping` de la página de inicio, que usa una ruta aparte.
- Formularios mínimos de registro y entrada. La versión definitiva es de la fase 1.

**Hecho cuando:** con la web **compilada** y servida por `apps/server`, un test registra un usuario, abre un WebSocket autenticado y comprueba que se rechaza uno anónimo.

### [x] F0-8 Prueba técnica: tablet y TV

**Modelo:** haiku · **Depende de:** F0-6 · **Propietario:** la prueba con su tablet y su TV

- `/lab/board`: mapa de 4000 × 3000 px, cuadrícula y 40 fichas que se arrastran, con zoom de dos dedos y contador de fotogramas.
- `/lab/display`: muestra los movimientos de `/lab/board` recibidos por WebSocket, y la hora del servidor para estimar el retraso.
- Accesible desde la red local; documenta cómo abrirlo.

Pide al propietario que rellene esta tabla:

| Prueba                                                    | Resultado                                                           |
| --------------------------------------------------------- | ------------------------------------------------------------------- |
| Arrastre y zoom fluidos en la tablet Android              | Sí, fluidos                                                         |
| Pestaña de Chrome enviada a la TV: retraso y nitidez      | Poco retraso; nítida                                                |
| Pantalla de Android duplicada en la TV: retraso y nitidez | Poco retraso; nítida (dato del propietario, sin detallar el método) |
| ¿Se apaga la pantalla de la tablet o la TV en 15 minutos? | No                                                                  |

**Hecho cuando:** la tabla está completa y la conclusión consta en [decisiones.md](decisiones.md). Las rutas `/lab` no se incluyen en la compilación de producción.

### [x] F0-9 Integración continua

**Modelo:** haiku · **Depende de:** F0-7

- GitHub Actions: instalación con lockfile congelado, formato, lint, tipos, tests y compilación.
- Playwright con una prueba: la página de inicio muestra ambos estados en verde.

**Hecho cuando:** los mismos pasos pasan en local. La ejecución en GitHub pasó tras publicar el repositorio (run 52514368944, todos los pasos en verde).

### [x] F0-10 Docker

**Modelo:** haiku · **Depende de:** F0-7

- `Dockerfile` por etapas, con usuario sin privilegios y comprobación de salud.
- `docker-compose.yml` con un volumen para `data/`.
- Instrucciones de arranque en el `README`.

**Hecho cuando:** `docker compose up` arranca la aplicación y los datos sobreviven a recrear el contenedor.

### [x] F0-11 Cierre

**Modelo:** haiku · **Depende de:** F0-8, F0-9, F0-10

- Actualiza en `AGENTS.md` el estado y los comandos reales.
- Marca la fase en el [roadmap](roadmap.md) y registra las decisiones nuevas.
- Ajusta los modelos recomendados de [ejecucion.md](ejecucion.md) con lo observado.

**Hecho cuando:** se cumplen los criterios de la fase 0 del roadmap.

## Notas y pendientes

- **F0-1 (resuelto):** el titular de `LICENSE` es `miwoo`, según indicó el propietario.
- **F0-2 (decisión tomada):** `format` y `format:check` excluyen `docs/`, porque hay 9 ficheros sin formato (sobre todo `.md`) y reformatearlos queda fuera de la tarea. Si se quiere incluir, hay que formatear esos ficheros primero.
- **F0-7 (decisiones):** `/ws` exige sesión (origen comprobado antes); el `ping` de la página de inicio pasa a `/ws/public`, que solo responde `pong`. Las tablas de Better Auth (`user`, `session`, `account`, `verification`) se escribieron a mano en `packages/db/src/schema.ts` y se migran con drizzle-kit; conviene regenerarlas con la CLI de Better Auth para confirmar que coinciden con su esquema. Los formularios usan `fetch` directo a `/api/auth/*`. Sin probar en navegador: la sesión y el cierre de sesión llegan en fase 1.
- **F0-10 (verificada con Rancher Desktop):** `docker compose up -d --build` construye y arranca; el contenedor llega a `healthy`; `/api/health` responde 200; el proceso corre como UID 10001. Los datos sobreviven a `docker compose down` y a un nuevo `up`: un usuario creado antes entra después. El `.env` local usa `HOST_PORT=3001` y `PUBLIC_URL=http://localhost:3001`, porque el dev server ocupa el 3000. Borrar el volumen con `docker compose down -v` elimina los datos.
- **F0-9:** la ejecución en GitHub no se ha comprobado, porque el repositorio aún no está publicado. Los pasos sí se han ejecutado en local, incluido `bun install --frozen-lockfile`. El e2e usa `channel: "chrome"` en local y Chromium instalado por CI. No se ha probado en `ubuntu-latest`.
- **F0-8 (resuelta):** el propietario probó `/lab/board` y `/lab/display` en su tablet Android y su TV, y rellenó la tabla. Conclusión en D-21. El retraso exacto en milisegundos no se midió: solo «poco retraso».
- **F0-6 (comprobación):** la página se comprobó en Chrome headless vía DevTools (Page.navigate y lectura del texto renderizado): «API: Funciona» y «WebSocket: Conectado». La reconexión (matar y reiniciar el servidor, ~3 s) se comprobó con un script contra el servidor real; no se ha repetido en la revisión del coordinador. `bun run dev` falla si queda un Vite de una ejecución anterior en el puerto 5173 (control `vite:command-lock`); hay que parar ese proceso antes.
- **F0-5:** `hono` 5.0.6 no trae adaptador de Bun en esta versión; se usa `@hono/bun` 1.0.3. Los estáticos se sirven con un handler propio (`Bun.file`) con comprobación de path traversal. El WebSocket ignora en silencio los mensajes inválidos, porque el protocolo aún no tiene mensaje de error. El `build` del servidor es un no-op hasta F0-6/F0-10.
- **F0-2:** `dev`, `build` y `test` terminan con código 0 aunque no haya tareas, porque ningún paquete define esos scripts aún. Turbo solo avisa.
