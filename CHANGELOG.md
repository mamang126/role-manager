# Historial de cambios

## 0.1 (sin publicar)

Pendiente de la autorización del propietario. Lo que incluye:

### Usuarios y salas (fase 1)
- Registro, entrada y panel de administración. El primer usuario que se registra es administrador.
- Salas con invitación por enlace y QR, y permisos por rol (máster y jugadores).

### Manual (fase 2)
- Manual del SRD 5.2.1 en español: búsqueda, navegación y ayudas emergentes.
- Guía «Tu primera partida» y página pública de licencias y atribución (`/licencias`).

### Personajes y dados (fase 3)
- Hojas de personaje con desglose del cálculo de nivel 1, asistente con recomendaciones y personajes pregenerados.
- Tiradas en el servidor, historial de la sala y tiradas ocultas al resto de jugadores.

### Tablero (fase 4)
- Escenas con mapas subidos (PNG, JPEG, WebP y GIF, con límites de tamaño y dimensiones) y cuadrícula ajustable.
- Fichas, dibujo con deshacer por herramienta, y escenas que el máster reordena o muestra.
- Sincronización en directo con vistas por audiencia: el máster, los jugadores y las pantallas solo reciben lo que les corresponde.
- Emparejamiento de pantallas (TV o tablet) con código y QR, y vista de pantalla completa que se recupera sola tras un corte.
- Presencia: quién está conectado en la sala y, para el máster, las pantallas.
- Copias de seguridad (`bun run backup`) y restauración (`bun run restore`), con guía en `docs/instalacion.md`.

### Seguridad
- Pruebas de fugas sobre 1000 secuencias aleatorias de acciones: ningún dato oculto llega a jugadores ni pantallas.
- El servidor rechaza el secreto de ejemplo, limita el tamaño de las peticiones y no permite enmarcar la aplicación.

### Pendiente para el propietario
- Pruebas en tablet y TV (fluidez, pantalla completa, corte de red), y prueba de la imagen Docker.
- Partida real completa (F4-16).
