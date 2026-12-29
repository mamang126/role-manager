# Fase 1: Usuarios y salas

Requisitos: US-1, US-2, US-3, US-4, SA-1, SA-2 y SA-3. Cómo ejecutar las tareas: [ejecucion.md](ejecucion.md).

**Resultado:** una persona sin cuenta escanea un QR, se registra y aparece en la sala.

### [ ] F1-1 Revisar el plan

**Modelo:** sonnet · **Depende de:** fase 0

- Contrasta este documento con el código de la fase 0 y corrige lo que no encaje.

**Hecho cuando:** cada tarea nombra paquetes y rutas que existen o que ella misma crea.

### [ ] F1-2 Datos de salas e invitaciones

**Modelo:** haiku · **Depende de:** F1-1

- Tablas `room`, `room_member` e `invitation` con sus repositorios, según [arquitectura.md](arquitectura.md#entidades-principales).
- Una sala siempre tiene al menos un máster, también ante cambios simultáneos.
- De la invitación solo se guarda el hash del token, la caducidad, los usos y si está revocada.

**Hecho cuando:** los tests cubren cada repositorio, un miembro duplicado y el intento de dejar una sala sin máster.

### [ ] F1-3 Permisos

**Modelo:** sonnet · **Depende de:** F1-1

- En `core`, una función pura que decide si un actor puede hacer una acción sobre un recurso. Deniega por defecto.
- Cubre administrador, máster, jugador, pantalla y ajeno a la sala. Ser administrador **no** da acceso al contenido de las salas.

**Hecho cuando:** una tabla de tests recorre todas las combinaciones de rol y acción.

### [ ] F1-4 Registro y sesión

**Modelo:** sonnet · **Depende de:** F1-3

- Convierte la prueba de F0-7 en definitiva: registro, entrada, salida y sesión actual.
- El primer usuario es administrador, aunque lleguen dos registros a la vez.
- Registro abierto o por invitación. En el segundo modo, un enlace de sala válido permite registrarse.
- Límite de intentos en registro y entrada. Los errores no revelan si un email existe.

**Hecho cuando:** hay tests del doble registro inicial, de ambos modos y del límite de intentos.

### [ ] F1-5 API de salas

**Modelo:** haiku · **Depende de:** F1-2, F1-3, F1-4 · **Revisión:** sonnet

- Crear, listar, ver, editar y archivar salas. Listar y expulsar miembros, y ceder el rol de máster.
- Toda ruta usa los permisos de `core`. A quien no pertenece a la sala se le responde 404, no 403.

**Hecho cuando:** cada ruta tiene un test con acceso y otro sin él.

### [ ] F1-6 API de invitaciones

**Modelo:** sonnet · **Depende de:** F1-5

- Crear con caducidad y máximo de usos, listar, revocar y aceptar.
- El token solo se devuelve al crearla. Aceptar dos veces no duplica al miembro ni gasta otro uso.
- Límite de intentos al aceptar.

**Hecho cuando:** los tests cubren invitación caducada, revocada, agotada y aceptada a la vez por dos personas con un solo uso.

### [ ] F1-7 Recuperar la contraseña

**Modelo:** sonnet · **Depende de:** F1-4

- El administrador genera un enlace de un solo uso que caduca en 24 horas. No ve la contraseña.
- Al usarlo se cierran las demás sesiones de ese usuario.

**Hecho cuando:** los tests cubren uso correcto, segundo uso, caducidad y cierre de sesiones.

### [ ] F1-8 Interfaz de cuenta y navegación

**Modelo:** haiku · **Depende de:** F1-4, F1-7

- Pantallas de registro, entrada y nueva contraseña. Navegación principal pensada para móvil.
- Tras entrar se vuelve a la página que se quería abrir, solo si pertenece a la propia web.

**Hecho cuando:** los formularios se usan con teclado y lector de pantalla, y muestran sus errores en español.

### [ ] F1-9 Interfaz de salas

**Modelo:** haiku · **Depende de:** F1-6, F1-8

- Lista, creación, ajustes y miembros. Invitar por enlace y QR, generado en local.
- El QR usa `PUBLIC_URL`; avisa si apunta a `localhost`, porque no funcionará en otro dispositivo.
- La página de invitación muestra el nombre de la sala y lleva a registrarse o entrar sin perder la invitación.

**Hecho cuando:** el recorrido completo funciona con un ancho de 360 px.

### [ ] F1-10 Panel de administración

**Modelo:** haiku · **Depende de:** F1-7, F1-8

- Lista de usuarios, desactivar y reactivar, enlace de contraseña y modo de registro.
- No se puede desactivar al último administrador.

**Hecho cuando:** desactivar a un usuario corta sus sesiones y sus WebSockets abiertos.

### [ ] F1-11 Prueba de extremo a extremo

**Modelo:** haiku · **Depende de:** F1-9, F1-10

- Playwright: un máster crea una sala, otra persona se registra desde la invitación y aparece como miembro, y una tercera no puede verla.

**Hecho cuando:** pasa tres veces seguidas en local y está en CI.

### [ ] F1-12 Cierre

**Modelo:** opus · **Depende de:** F1-11 · **Propietario:** prueba el recorrido con su móvil

- Revisión de seguridad de toda la fase. Actualiza `AGENTS.md`, el roadmap y las decisiones.

**Hecho cuando:** no quedan fallos importantes abiertos y el propietario ha entrado en una sala con su móvil.

## Notas y pendientes

Nada todavía.
