# Decisiones

Estados: **Aceptada** (confirmada por el propietario del proyecto), **Propuesta** (se aplica salvo objeción), **Aplazada** y **Sustituida**. Una decisión que cambia no se borra: se marca como sustituida y se enlaza la nueva.

## Registro

| ID | Decisión | Estado | Motivo |
| --- | --- | --- | --- |
| D-01 | Bun, Next.js, shadcn, Drizzle y Turborepo | Sustituida en parte por D-13 | Elección inicial; solo cambia Next.js |
| D-02 | SQLite y PostgreSQL configurables | Sustituida por D-14 | |
| D-03 | Primer sistema: D&D 5e, SRD 5.2.1 | Aceptada | Conocido, con licencia abierta y PDF oficial en español |
| D-04 | Juego presencial primero | Aceptada | Es el uso principal |
| D-05 | Self-hosted | Aceptada | Cada grupo controla su instancia |
| D-06 | Español, preparado para otros idiomas | Aceptada | Accesible para novatos hispanohablantes |
| D-07 | Biome para lint y formato | Sustituida por D-15 | |
| D-08 | Servidor de tiempo real separado de Next.js | Sustituida por D-13 | |
| D-09 | Konva para el tablero | Aceptada | Licencia MIT; tldraw exige clave de licencia en producción. Prueba técnica 2 (F0-8): arrastre y zoom fluidos en tablet Android |
| D-10 | Better Auth | Aceptada | Su adaptador de Drizzle admite SQLite y PostgreSQL. Prueba técnica 1 (F0-7): un solo proceso Hono en Bun sirve la web compilada, la API, Better Auth y el WebSocket |
| D-11 | Un esquema Drizzle por dialecto tras repositorios | Aplazada a la fase 6 | Drizzle no ofrece un esquema común |
| D-12 | Código en inglés; interfaz y documentación en español | Propuesta | Convención habitual en código |
| D-13 | Vite, React y TanStack Router, con Hono sobre Bun en un solo proceso | Aceptada | Sin necesidad de SSR ni SEO; API y WebSockets juntos |
| D-14 | Solo SQLite en el MVP; PostgreSQL en la fase 6 | Aceptada | Llegar antes al MVP |
| D-15 | `bun lint` y `bun fmt`, con Bun 1.5 o posterior | Aceptada | Incluidos en Bun; una dependencia menos |
| D-16 | Manual y personajes antes que el tablero | Aceptada | La prioridad es ayudar a los novatos |
| D-17 | Open source con licencia MIT | Aceptada | El contenido del SRD conserva CC-BY-4.0 y va señalado aparte |
| D-18 | Dados solo digitales | Aceptada | |
| D-19 | Ayuda de turno a partir de la hoja, sin leer el tablero | Aceptada | Útil para novatos con un coste razonable |
| D-20 | Los jugadores ven solo un resumen de los demás personajes | Aceptada | Protege los secretos de cada personaje |
| D-21 | La pantalla es una página web; sin receptor propio de Google Cast | Aceptada | Prueba de F0-8: en local, tablet Android y TV con poco retraso y nítidas, y la pantalla no se apaga a los 15 minutos |
| D-22 | Dados y tiradas básicas en la fase 3, dentro del MVP | Aceptada | Al ser solo digitales, sin ellos no se puede jugar |
| D-23 | El máster puede hacer tiradas ocultas | Aceptada | |
| D-24 | Dados 3D con three.js y Rapier, y resultado decidido por el servidor | Propuesta | Vistosos sin que el navegador pueda alterar la tirada |
| D-25 | i18next para los textos | Propuesta | Muy extendido y sin depender de un framework de servidor |
| D-26 | Un plan `fase-N.md` por fase, con modelo recomendado por tarea | Aceptada | Permite ejecutar con subagentes y modelos más económicos |
| D-27 | Con registro cerrado, un enlace de sala válido permite crear cuenta | Propuesta | Es la forma natural de invitar a alguien nuevo |
| D-28 | El administrador no accede al contenido de las salas | Propuesta | Administrar la instancia no implica ver las partidas |
| D-29 | `/ws/public` (estado de la página de inicio, sin sesión) acepta `PUBLIC_URL` o el mismo host que la petición; `/ws` con sesión sigue solo con `PUBLIC_URL` | Propuesta | Una tablet en la LAN abre el servidor por su IP y, con solo `PUBLIC_URL`, la página de inicio no conectaba. El mismo host impide que otra web se conecte |
| D-30 | Adaptador de Bun para Hono con `@hono/bun` 1.0.3 | Propuesta | Hono 5.0.6 no trae adaptador de Bun en esa versión. Es una dependencia fuera de la lista de versiones: el propietario debe confirmarla |
| D-31 | La web estática la sirve un handler propio (`Bun.file`), con comprobación de path traversal, en lugar de un middleware de estáticos | Propuesta | Evita depender de un middleware de Hono aún no probado con Hono 5; la comprobación queda explícita y con tests |
| D-32 | El WebSocket ignora en silencio los mensajes no válidos | Propuesta | El protocolo aún no tiene mensaje de error. Revisar al definir el protocolo de la fase 1 |
| D-33 | Una sola conexión SQLite (`openDatabaseHandle`) la comparten los ajustes y Better Auth | Propuesta | Un único fichero y una sola conexión en WAL. Los repositorios siguen detrás de su interfaz; Better Auth recibe el handle de Drizzle, única excepción a no exportar Drizzle |
| D-34 | `format` y `format:check` excluyen `docs/` | Propuesta | Hay 9 ficheros sin formato (sobre todo `.md`); reformatearlos queda fuera de la fase 0 |
| D-35 | El rol (`admin` o `user`) y el estado activo son columnas de `user`; el primer usuario es administrador por un disparador SQL | Propuesta | Atómico aunque lleguen dos registros a la vez. Los clientes no pueden fijar ninguno de los dos (`input: false`) |
| D-36 | Registro y entrada con límite de intentos propio, en memoria y por dirección (10 cada 15 minutos) | Propuesta | El límite de Better Auth está apagado fuera de producción y depende de la IP del proxy. `TRUST_PROXY` activa `X-Forwarded-For` solo detrás de un proxy propio |
| D-37 | El registro es `POST /api/auth/sign-up/email` propio, por encima de Better Auth, y el modo por defecto es «por invitación» | Propuesta | Permite exigir invitación, serializar el alta y devolver siempre el mismo error genérico, también con un email repetido. El primer usuario siempre puede registrarse |
| D-38 | Un desactivado recibe el mismo error que una contraseña incorrecta | Propuesta | No revela qué cuentas existen ni cuáles están desactivadas |
| D-39 | Las rutas que cambian datos rechazan un `Origin` distinto de `PUBLIC_URL` | Propuesta | Defensa en profundidad frente a CSRF, además de la cookie `SameSite=Lax` |
| D-40 | Enlace de invitación `PUBLIC_URL/invite/<token>`; token de 256 bits aleatorios, solo se guarda su SHA-256 y el servidor lo devuelve una vez. Cualquier enlace inválido responde igual (404 `invalid_invitation`) | Propuesta | No se distingue caducado, revocado o agotado, para no dar pistas. Límite de 30 intentos cada 15 minutos por dirección |
| D-41 | Recuperar la contraseña: enlace de un solo uso (`/reset/<token>`) en tabla propia `password_reset`, hash del token, 24 horas; un enlace nuevo anula el anterior. No se usa el flujo de Better Auth | Propuesta | El de Better Auth está pensado para enviar correo. Al usarlo se cambia la hash con el contexto de Better Auth y se borran todas las sesiones del usuario |
| D-42 | No se usa el plugin `admin` de Better Auth | Propuesta | Incluye suplantación de usuarios, que contradice D-28. El panel usa rutas propias bajo `/api/admin` |
| D-43 | El QR de la invitación se dibuja en el navegador con `uqr` 0.1.3 (MIT, sin dependencias) y se muestra como imagen `data:` | Propuesta | Funciona sin Internet y sin inyectar HTML. La API devuelve el enlace completo porque solo el servidor conoce `PUBLIC_URL` |
| D-44 | Desactivar a un usuario cierra sus WebSockets abiertos con el código 4403, mediante un registro de conexiones por usuario en el servidor | Propuesta | Borrar la sesión de la base de datos no corta una conexión ya abierta |
| D-45 | Las pruebas E2E arrancan el servidor con `e2e/server.ts`, que borra la base de datos, y corren con un solo trabajador | Propuesta | El primer usuario es administrador y los tests comparten cuentas; con la base de datos antigua fallarían al repetirlos |
| D-46 | Tras entrar solo se vuelve a una ruta de la propia web (`safeRedirect`): empieza por `/`, no por `//`, sin `\` ni caracteres de control | Propuesta | Evita redirecciones abiertas desde un enlace de inicio de sesión manipulado |
| D-47 | Límite de confianza del enlace de contraseña: quien lo genera (el administrador) podría usarlo antes que el usuario y entrar en su cuenta | Propuesta | Es inherente a recuperar la contraseña sin correo (US-4). D-28 protege del acceso por permisos, no de un administrador que suplante cuentas; en una instancia propia el administrador ya controla la máquina. Se avisa en la guía de instalación (fase 4) |
| D-48 | Detrás de un proxy inverso hay que activar `TRUST_PROXY`; sin él, todos comparten la dirección del proxy y los límites de intentos se agotan entre todos | Propuesta | Con `TRUST_PROXY` activado y el servidor expuesto sin proxy, la cabecera `X-Forwarded-For` se puede falsear y evita los límites. Documentado en `.env.example` |
| D-49 | Solo `sign-out` y `get-session` de Better Auth son accesibles; el resto de sus rutas responde 404 | Propuesta | Registro y entrada tienen rutas propias con límites y reglas; `change-password`, `update-user` o `list-sessions` se saltarían esos límites. Lo que se necesite se añade a la lista a propósito |
| D-50 | Una migración promueve a administrador al usuario más antiguo si no hay ninguno | Propuesta | Las bases de datos de la fase 0 (por ejemplo el volumen de Docker) tienen usuarios sin rol, y el disparador solo actúa al insertar: sin esto, la primera persona invitada sería administradora |
| D-51 | La fuente del manual es el PDF oficial en español (SRD 5.2.1, hash fijado en `packages/system-dnd5e/source/SOURCE.md`), extraído con un script con `pdftotext`. La conversión a Markdown de terceros (alex3rq, CC-BY-4.0) solo sirve para comparar | Propuesta | La conversión tiene licencia compatible y su texto coincide con el PDF donde se pudo comprobar (28 de 50 líneas al azar idénticas tras normalizar; en las demás el prefijo y el sufijo sí coinciden y la diferencia está en la maquetación del PDF), pero son 1 220 ficheros sin garantía de fidelidad, con enlaces añadidos y fórmulas en LaTeX. Con el PDF el origen es único y verificable, a costa de reparar guiones partidos y cabeceras. Necesita `pdftotext` (poppler) solo para regenerar el contenido, no para ejecutar la aplicación |
| D-52 | Contenido del manual: IDs en inglés en kebab case, únicos por tipo; referencias `tipo/id`; textos por idioma (`{ es: … }`); prosa en texto plano. Los campos que la fuente no da son opcionales, nunca inventados | Propuesta | Las hojas guardan IDs y no nombres traducidos. Los esquemas (`packages/system-dnd5e/src/schemas.ts`) se afinan en cada tarea de importación con lo que traiga el PDF, cambiando antes los tests |

## Funcionalidades propuestas

| Idea | Estado |
| --- | --- |
| Personajes pregenerados | Fase 3 |
| «¿De dónde sale este número?» | Fase 3 |
| Emparejar la pantalla con un código | Fase 4 |
| «¿Qué puedo hacer en mi turno?» | Aceptada, fase 5 |
| Enviar a la pantalla imágenes, GIF, pistas, YouTube, iniciativa y tiradas | Aceptada, fase 5 |
| Dados 3D en el móvil | Fase 3 |
| Dados que ruedan en la TV | Fase 5 |
| Niebla de guerra | Fase 5 |
| Aventura de ejemplo | Deseable, fase 6 |
| Registrar dados físicos | Descartada |
| Sesión cero | Descartada |
| Música y ambiente | Aplazada |

## Preguntas abiertas

Ninguna bloquea la fase 0. Se aplica el valor por defecto si no hay respuesta.

| ID | Pregunta | Valor por defecto | Decidir antes de |
| --- | --- | --- | --- |
| P-03 | ¿Puede el máster editar las hojas de los jugadores? | Sí, y queda registrado | Fase 3 |
| P-05 | ¿Cómo se generan las características? | Las opciones del SRD, con la más sencilla recomendada | Fase 3 |
| P-06 | ¿Un personaje puede estar en varias salas? | No; se puede duplicar | Fase 3 |
| P-07 | ¿Más de un máster por sala? | No, pero el modelo lo permite | Fase 4 |
| P-10 | ¿Nombre definitivo del proyecto? | Role Manager | Publicar el repositorio |

Resueltas: P-01 (D-17), P-02 (TV con envío desde Android y tablet Android), P-04 (D-20), P-08 (tabla anterior) y P-09 (D-23).

## Fuentes

Consultadas el 29-12-2026.

- [SRD en D&D Beyond](https://www.dndbeyond.com/srd)
- [Licencia de tldraw](https://tldraw.dev/sdk-features/license-key) y [Konva](https://konvajs.org/docs/about.html)
- [Drizzle con bun:sqlite](https://orm.drizzle.team/docs/get-started/bun-sqlite-new)
- [Adaptador Drizzle de Better Auth](https://better-auth.com/docs/adapters/drizzle)
- [WebSockets en Hono](https://hono.dev/helpers/websocket)
- [Novedades de Bun 1.5](https://bun.com/blog/release-notes/bun-v1.5.0)
- [dice-box-threejs](https://github.com/3d-dice/dice-box-threejs)
- [Registro de receptores de Google Cast](https://developers.google.com/cast/docs/registration)
