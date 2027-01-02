# Historial de cambios

## Sin publicar

- Los pueblos, aldeas y ciudades generados traen ya sus lugares sugeridos (taberna, posada, herrería…), sin tener que pedirlos. Se pueden renombrar, quitar u ocultar.
- El proyecto se llama ahora **Tapete**. Cambia solo el nombre visible: no hay que tocar la instalación ni los datos.
- Hoja de personaje nueva: la vida se cambia tocando su barra y dice cómo quedará, los botones de ataque y las habilidades son la tirada, «Lanzar» gasta el espacio de conjuro con aviso y deshacer, y un «?» subraya lo que se puede consultar. Tres columnas en el ordenador.
- Tablero del máster a pantalla completa: herramientas junto al mapa, escenas en árbol arriba y un panel con la mesa y lo propio de cada mapa.
- Al tocar una ficha o un lugar salen sus opciones al lado. En los mapas de reino, un botón pone o quita una sola ficha para todo el grupo.
- La sala se divide en «Jugar» y «Preparar la mesa»; quien juega solo ve lo primero. Los dados se eligen tocándolos.
- Crear un personaje: opciones en cuadrícula con la elegida explicada al lado, y las clases de más fácil a más difícil.
- Aspecto nuevo: colores «Tapete» en oscuro y en claro, botones y campos más claros, y una cabecera de una línea con menú de cuenta.
- Las fichas nuevas buscan siempre una casilla libre; antes, las de personajes y las que llevan nombre se apilaban en el centro.
- Generador de mazmorras, con niebla de guerra: salas, pasillos, puertas normales, con llave y secretas, trampas, escaleras, muebles y una nota por sala para el máster. La pantalla solo recibe lo que se va descubriendo. Cambia la base de datos (migración 0014) y hay que recargar las pantallas emparejadas.
- Generador de pueblos y ciudades: «Generar mapa» pregunta ahora entre reino y pueblo o ciudad. Se eligen tamaño, murallas, castillo, plaza, templo, río, costa, arrabales, cultivos y jardines; se cambian estilo y colores; se ponen nombres a barrios y lugares, y el mapa se puede deformar arrastrando.
- Generador de mapas de reino al crear una escena, con opciones de terreno, estilo, pueblos, bosques, montañas y ríos. Una escena también se puede crear directamente con una imagen.
- La cuadrícula de una escena se puede ocultar. Los mapas generados empiezan sin ella. Tras actualizar, hay que recargar las pantallas emparejadas.
- Zona de la pantalla sin números, fichas rápidas, selector de dados y ficha de personaje por pestañas.
- GIF de GIPHY en el tablero (opcional, con `GIPHY_API_KEY`). Una versión anterior no puede leer las escenas que los usen.

## 0.1.0 (31-12-2026)

Primera versión publicada.

### Usuarios y salas (fase 1)
- Registro, entrada y panel de administración. El primer usuario que se registra es administrador.
- Salas con invitación por enlace y QR, y permisos por rol (máster y jugadores).

### Manual (fase 2)
- Manual del SRD 5.2.1 en español: búsqueda, navegación y ayudas emergentes.
- Guía «Tu primera partida» y página pública de licencias y atribución (`/licencias`).

### Personajes y dados (fase 3)
- Hojas de personaje con desglose del cálculo de nivel 1, asistente con recomendaciones y personajes pregenerados.
- Tiradas en el servidor, historial de la sala y tiradas ocultas al resto de jugadores.
- Dados en 3D y 2D, con color, sonido y vibración.

### Tablero (fase 4)
- Escenas con mapas subidos (PNG, JPEG, WebP y GIF, con límites de tamaño y dimensiones) y cuadrícula ajustable.
- Fichas, dibujo (con flechas) y deshacer por herramienta, y escenas que el máster reordena o muestra.
- Tablero del máster a pantalla completa, con pestañas; desde él se ven las tiradas y los personajes de la mesa y se tiran dados.
- La pantalla muestra unos segundos las tiradas públicas.
- Sincronización en directo con vistas por audiencia: el máster, los jugadores y las pantallas solo reciben lo que les corresponde.
- Emparejamiento de pantallas (TV o tablet) con código y QR, y vista de pantalla completa que se recupera sola tras un corte.
- Presencia: quién está conectado en la sala y, para el máster, las pantallas.
- Copias de seguridad (`bun run backup`) y restauración (`bun run restore`), con guía en `docs/instalacion.md`.

### Seguridad
- Pruebas de fugas sobre 1000 secuencias aleatorias de acciones: ningún dato oculto llega a jugadores ni pantallas.
- El servidor rechaza el secreto de ejemplo, limita el tamaño de las peticiones y no permite enmarcar la aplicación.
- Límite de entradas fallidas por cuenta, además del límite por dirección.

### Limitaciones conocidas
- No hay cuota de imágenes por usuario ni por sala: cada fichero tiene límite, pero no el total. Invita solo a gente de confianza y vigila el espacio en disco.
- Detrás de un proxy, configura `TRUST_PROXY` y, si aplica, `CLIENT_IP_HEADER`, y no dejes el puerto de la aplicación accesible desde fuera (ver `docs/instalacion.md`).
