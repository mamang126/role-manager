# Fase 1: Usuarios y salas

Requisitos: US-1, US-2, US-3, US-4, SA-1, SA-2 y SA-3. Cómo ejecutar las tareas: [ejecucion.md](ejecucion.md).

**Resultado:** una persona sin cuenta escanea un QR, se registra y aparece en la sala.

### [x] F1-1 Revisar el plan

**Modelo:** sonnet · **Depende de:** fase 0

- Contrasta este documento con el código de la fase 0 y corrige lo que no encaje.

**Hecho cuando:** cada tarea nombra paquetes y rutas que existen o que ella misma crea.

### [x] F1-2 Datos de salas e invitaciones

**Modelo:** haiku · **Depende de:** F1-1

- Ficheros: `packages/db/src/schema.ts` (tablas), `rooms-repository.ts` e `invitations-repository.ts`, exportados desde `index.ts` y devueltos por `openDatabaseHandle`. Imita `settings-repository.ts` y su test en `index.test.ts`.
- Migración con `bun run db:generate` en `packages/db`; no se escribe a mano.
- Atomicidad: transacciones síncronas de Drizzle (nada de leer y escribir con `await` en medio).
- Tablas `room`, `room_member` e `invitation` con sus repositorios, según [arquitectura.md](arquitectura.md#entidades-principales).
- Una sala siempre tiene al menos un máster, también ante cambios simultáneos.
- De la invitación solo se guarda el hash del token, la caducidad, los usos y si está revocada.

**Hecho cuando:** los tests cubren cada repositorio, un miembro duplicado y el intento de dejar una sala sin máster.

### [x] F1-3 Permisos

**Modelo:** sonnet · **Depende de:** F1-1

- Ficheros: `packages/core/src/permissions.ts` y `permissions.test.ts`; se exporta desde `packages/core/src/index.ts`.
- En `core`, una función pura que decide si un actor puede hacer una acción sobre un recurso. Deniega por defecto.
- Cubre administrador, máster, jugador, pantalla y ajeno a la sala. Ser administrador **no** da acceso al contenido de las salas.

**Hecho cuando:** una tabla de tests recorre todas las combinaciones de rol y acción.

### [x] F1-4 Registro y sesión

**Modelo:** sonnet · **Depende de:** F1-3

- Ficheros: `apps/server/src/auth.ts` (columnas `role` y `active` del usuario, bloqueo de inactivos), `register.ts`, `rate-limit.ts` y rutas en `app.ts`. Test imitando `auth.test.ts`.
- Límite de intentos propio, en memoria (el de Better Auth no se usa: depende de la IP del proxy y está apagado fuera de producción).
- Primer administrador: disparador SQL en la migración, atómico aunque lleguen dos registros a la vez.
- Convierte la prueba de F0-7 en definitiva: registro, entrada, salida y sesión actual.
- El primer usuario es administrador, aunque lleguen dos registros a la vez.
- Registro abierto o por invitación. En el segundo modo, un enlace de sala válido permite registrarse.
- Límite de intentos en registro y entrada. Los errores no revelan si un email existe.

**Hecho cuando:** hay tests del doble registro inicial, de ambos modos y del límite de intentos.

### [x] F1-5 API de salas

**Modelo:** haiku · **Depende de:** F1-2, F1-3, F1-4 · **Revisión:** sonnet

- Ficheros: `apps/server/src/routes/rooms.ts` y su test. Cualquier acceso pasa por `can()` de `core`.
- Crear, listar, ver, editar y archivar salas. Listar y expulsar miembros, y ceder el rol de máster.
- Toda ruta usa los permisos de `core`. A quien no pertenece a la sala se le responde 404, no 403.

**Hecho cuando:** cada ruta tiene un test con acceso y otro sin él.

### [x] F1-6 API de invitaciones

**Modelo:** sonnet · **Depende de:** F1-5

- Ficheros: `apps/server/src/routes/invitations.ts` y su test. El enlace completo (`PUBLIC_URL/invite/<token>`) lo construye el servidor.
- Crear con caducidad y máximo de usos, listar, revocar y aceptar.
- El token solo se devuelve al crearla. Aceptar dos veces no duplica al miembro ni gasta otro uso.
- Límite de intentos al aceptar.

**Hecho cuando:** los tests cubren invitación caducada, revocada, agotada y aceptada a la vez por dos personas con un solo uso.

### [x] F1-7 Recuperar la contraseña

**Modelo:** sonnet · **Depende de:** F1-4

- Ficheros: tabla `password_reset` y `users-repository.ts` en `packages/db`; `apps/server/src/routes/admin.ts` y `routes/password-reset.ts`. El hash de la contraseña se hace con el contexto de Better Auth (`auth.$context`).
- El administrador genera un enlace de un solo uso que caduca en 24 horas. No ve la contraseña.
- Al usarlo se cierran las demás sesiones de ese usuario.

**Hecho cuando:** los tests cubren uso correcto, segundo uso, caducidad y cierre de sesiones.

### [x] F1-8 Interfaz de cuenta y navegación

**Modelo:** haiku · **Depende de:** F1-4, F1-7

- Ficheros: `apps/web/src/features/auth/*`, `routes/`, `router.tsx`, `i18n/es.ts`. Redirección segura en `features/auth/redirect.ts` con test.
- Pantallas de registro, entrada y nueva contraseña. Navegación principal pensada para móvil.
- Tras entrar se vuelve a la página que se quería abrir, solo si pertenece a la propia web.

**Hecho cuando:** los formularios se usan con teclado y lector de pantalla, y muestran sus errores en español.

### [x] F1-9 Interfaz de salas

**Modelo:** haiku · **Depende de:** F1-6, F1-8

- Ficheros: `apps/web/src/features/rooms/*`. QR con una dependencia local (`uqr`); la API devuelve el enlace completo.
- Lista, creación, ajustes y miembros. Invitar por enlace y QR, generado en local.
- El QR usa `PUBLIC_URL`; avisa si apunta a `localhost`, porque no funcionará en otro dispositivo.
- La página de invitación muestra el nombre de la sala y lleva a registrarse o entrar sin perder la invitación.

**Hecho cuando:** el recorrido completo funciona con un ancho de 360 px.

### [x] F1-10 Panel de administración

**Modelo:** haiku · **Depende de:** F1-7, F1-8

- Ficheros: `apps/web/src/features/admin/*`; en el servidor, registro de WebSockets abiertos por usuario (`apps/server/src/connections.ts`).
- Lista de usuarios, desactivar y reactivar, enlace de contraseña y modo de registro.
- No se puede desactivar al último administrador.

**Hecho cuando:** desactivar a un usuario corta sus sesiones y sus WebSockets abiertos.

### [x] F1-11 Prueba de extremo a extremo

**Modelo:** haiku · **Depende de:** F1-9, F1-10

- Ficheros: `apps/web/e2e/rooms.e2e.ts` y `e2e/server.ts` (borra la base de datos antes de arrancar).
- Playwright: un máster crea una sala, otra persona se registra desde la invitación y aparece como miembro, y una tercera no puede verla.

**Hecho cuando:** pasa tres veces seguidas en local y está en CI.

### [x] F1-12 Cierre

**Modelo:** opus · **Depende de:** F1-11 · **Propietario:** prueba el recorrido con su móvil

- Revisión de seguridad de toda la fase. Actualiza `AGENTS.md`, el roadmap y las decisiones.

**Hecho cuando:** no quedan fallos importantes abiertos y el propietario ha entrado en una sala con su móvil.

## Notas y pendientes

- F1-1: el plan encaja con el código. Un solo cambio: los permisos y los datos no necesitan el contrato `game-system`; `systemId` es un texto validado contra una lista (`dnd5e`).
- F1-11: `ci.yml` ya ejecuta `bun run e2e`, así que la prueba está en CI, pero no se ha comprobado en GitHub: falta hacer push (con permiso del propietario) y ver que pasa.
- F1-8 y F1-9 se hicieron en el mismo commit que F1-10, salvo el servidor de administración y la prueba E2E, que tienen el suyo.
- Las tareas se ejecutan en una sola sesión, por orden, porque se pidió completar la fase entera.

### Revisión de seguridad (F1-12, hecha por quien implementó la fase)

Comprobado con tests o a mano:

- Permisos: cada ruta de sala se prueba con acceso, sin permiso dentro de la sala (403) y ajeno (404). El administrador que no es miembro recibe 404.
- Datos ocultos: ninguna respuesta incluye el token ni su hash (invitaciones y enlaces de contraseña), ni contraseñas, ni correos de otros miembros.
- Concurrencia: primer administrador (disparador SQL), último máster, último uso de una invitación, un solo uso del enlace de contraseña y último administrador activo.
- Errores que no revelan: registro (correo repetido = mismo error que una contraseña corta), entrada (desconocido, contraseña errónea y desactivado), enlace de invitación (caducado, revocado, agotado y desconocido).
- CSRF: `Origin` ajeno rechazado en cualquier método que cambia datos.
- Redirección tras entrar: solo rutas propias (`safeRedirect`, con tests de `//`, `\`, otros orígenes y caracteres de control).
- Better Auth: las rutas que no usa la web ya no están expuestas, y las variantes de ruta no esquivan el registro cerrado ni el límite de intentos.

Encontrado y corregido durante la revisión:

- Una base de datos de la fase 0 con usuarios habría dejado sin administrador a la instancia, y la primera persona invitada lo habría sido (D-50).
- Better Auth exponía rutas sin límite ni reglas propias (D-49).
- Tras entrar, el menú seguía mostrando «Entrar» hasta recargar: lo encontró la prueba E2E de la invitación.
- La invitación se perdía al pasar de «Entrar» a «Crear cuenta».

Pendiente o aceptado:

- Un administrador puede usar el enlace de contraseña antes que el usuario (D-47).
- Tras un proxy inverso hace falta `TRUST_PROXY=true`; sin él todos comparten los 10 intentos (D-48). En Docker Desktop de Windows no se ha comprobado qué dirección ve el servidor.
- `docker compose up --build` no se ha podido probar con esta fase: el servicio de Docker no estaba en marcha.
- Con `PUBLIC_URL=http://localhost:…`, desde otro dispositivo toda petición que cambia datos se rechaza por origen: hay que poner la IP de la red local en `PUBLIC_URL`. Con `bun run dev` desde el móvil no funciona por lo mismo.
- El propietario probó el recorrido con su móvil (registro por QR y aparición en la sala) y funciona. Falta solo que el CI pase en GitHub (hace falta push, con su permiso).
