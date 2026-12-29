# Fase 4: Tablero y MVP

Requisitos: TA-1, TA-2, TA-3, TA-4, TA-5, TA-6, TA-7, TA-8, PA-1 y SA-4. Cómo ejecutar las tareas: [ejecucion.md](ejecucion.md).

**Resultado:** el máster dirige, la TV lo muestra y se publica la versión 0.1.

### [ ] F4-1 Revisar el plan

**Modelo:** sonnet · **Depende de:** fase 1, F0-8 · **Propietario:** responde P-07

- Contrasta este documento con el código y con los resultados de las pruebas en tablet y TV.

**Hecho cuando:** el plan está corregido y P-07 está resuelta.

### [ ] F4-2 Datos del tablero

**Modelo:** haiku · **Depende de:** F4-1

- Tablas `scene`, `token`, `drawing`, `display` y `asset` con repositorios. Coordenadas en unidades del mapa, no en píxeles de pantalla.
- Guardar un cambio e incrementar la revisión ocurre en la misma transacción.

**Hecho cuando:** los tests cubren cambios simultáneos sobre una misma escena.

### [ ] F4-3 Protocolo y vistas por audiencia

**Modelo:** opus · **Depende de:** F4-2

- Intenciones y eventos del tablero en `protocol`. En `core`, funciones puras que convierten una escena y un evento en lo que ve cada audiencia.
- Ocultar una ficha se envía como su eliminación; mostrarla, como su creación. Cada audiencia tiene su propia numeración de cambios.

**Hecho cuando:** ningún dato, ID, conteo ni salto de numeración delata un elemento oculto en los tests.

### [ ] F4-4 Motor de tiempo real

**Modelo:** opus · **Depende de:** F4-3

- Recibir, validar, autorizar, guardar y difundir. Posiciones intermedias limitadas en frecuencia y sin guardar.
- Escena completa al conectar y ante un salto. Expulsar a un miembro corta su conexión.
- Límites de tamaño y de mensajes por segundo.

**Hecho cuando:** un cliente que se desconecta a mitad de cien cambios termina con el mismo estado que los demás.

### [ ] F4-5 Subida de imágenes

**Modelo:** sonnet · **Depende de:** F4-2 · **Revisión:** sonnet

- Valida por contenido, limita tamaño y píxeles, recodifica y elimina metadatos. Acepta PNG, JPEG, WebP y GIF. Rechaza SVG.
- Elige la librería comprobando que funciona con Bun en Windows y en la imagen Docker de Linux.
- Cada imagen se sirve solo a quien puede verla. Las de escenas sin mostrar son solo del máster.

**Hecho cuando:** los tests rechazan un SVG renombrado, una imagen gigante comprimida y el acceso desde otra sala.

### [ ] F4-6 Lienzo

**Modelo:** sonnet · **Depende de:** F4-4

- Componente con Konva: mapa, cuadrícula, desplazamiento y zoom con ratón y dos dedos. Lo comparten máster y pantalla.
- Conexión con reintentos y aplicación de eventos.

**Hecho cuando:** mantiene la fluidez medida en F0-8 con el mismo número de fichas.

### [ ] F4-7 Mapas y cuadrícula

**Modelo:** haiku · **Depende de:** F4-5, F4-6

- Subir un mapa y ajustar tamaño y posición de la cuadrícula viendo el resultado. También un tablero vacío sin imagen.

**Hecho cuando:** un mapa con cuadrícula dibujada se alinea en menos de un minuto.

### [ ] F4-8 Fichas

**Modelo:** haiku · **Depende de:** F4-7

- Añadir desde los personajes de la sala o genéricas, mover con ajuste opcional a la cuadrícula, tamaño, nombre, color, ocultar y borrar. Deshacer.
- Alternativa con teclado para mover la ficha elegida.
- Retrato propio para los personajes, usando la subida de F4-5.

**Hecho cuando:** los cambios se ven al momento y vuelven atrás si el servidor los rechaza.

### [ ] F4-9 Dibujo

**Modelo:** haiku · **Depende de:** F4-8

- Trazo, línea, rectángulo, círculo, color, grosor, goma, ocultar y deshacer. En tablet, un dedo dibuja y dos desplazan.
- Los trazos se simplifican antes de guardarlos.

**Hecho cuando:** doscientos trazos no afectan a la fluidez.

### [ ] F4-10 Escenas

**Modelo:** haiku · **Depende de:** F4-9

- Crear, duplicar, ordenar y borrar. El máster prepara una mientras los demás ven otra, y siempre ve claro cuál está en pantalla.

**Hecho cuando:** editar una escena no mostrada no envía nada a jugadores ni pantallas.

### [ ] F4-11 Emparejar pantallas

**Modelo:** sonnet · **Depende de:** F4-4 · **Revisión:** sonnet

- `/display` muestra un código corto y un QR que caducan; el máster los confirma viendo qué dispositivo es.
- Credencial de solo lectura, limitada a la sala, guardada como hash y revocable al instante. Límite de intentos.

**Hecho cuando:** los tests cubren código caducado, adivinado y reutilizado, revocación con la pantalla conectada e intento de escritura.

### [ ] F4-12 Vista de pantalla

**Modelo:** haiku · **Depende de:** F4-6, F4-11

- Pantalla completa, sin controles ni datos privados. El máster elige qué zona se ve. Reconecta sola.
- Toque inicial para activar pantalla completa y sonido, y mantener la pantalla encendida si hay HTTPS.
- Guía dentro de la app para tablet y TV, con la **advertencia de no duplicar el dispositivo del máster**.

**Hecho cuando:** se recupera sola tras reiniciar el servidor y tras un corte de red de un minuto.

### [ ] F4-13 Presencia

**Modelo:** haiku · **Depende de:** F4-4

- Quién está conectado en la sala, y para el máster también las pantallas. Varias pestañas cuentan como una persona.

**Hecho cuando:** los tests cubren dos pestañas de la misma persona y una desconexión brusca.

### [ ] F4-14 Pruebas de fugas y rendimiento

**Modelo:** sonnet · **Depende de:** F4-10, F4-12, F4-13

- Prueba que genera secuencias aleatorias de acciones del máster, graba todo lo que reciben jugador y pantalla y busca los datos ocultos.
- Mide el tiempo desde el movimiento hasta la pantalla en red local.

**Hecho cuando:** no hay fugas en mil secuencias y el percentil 95 está por debajo de 200 ms.

### [ ] F4-15 Instalación y copias de seguridad

**Modelo:** haiku · **Depende de:** F4-14

- Guía para quien no programa: instalar, abrir desde otros dispositivos, HTTPS opcional, actualizar, copiar y restaurar.
- La copia usa un mecanismo seguro de SQLite e incluye las imágenes. Copiar el fichero en caliente no sirve.

**Hecho cuando:** la guía se ha seguido literalmente desde cero, y una copia hecha con el servidor en marcha se restaura con todos los datos.

### [ ] F4-16 Partida real

**Modelo:** sonnet · **Depende de:** F4-15, fase 2, fase 3 · **Propietario:** juega una sesión con su grupo

- Prepara una lista de comprobación previa y un formulario corto de incidencias. Después, corrige lo que impidió jugar y anota el resto.

**Hecho cuando:** se ha jugado una sesión completa sin volver al papel por un fallo de la app.

### [ ] F4-17 Versión 0.1

**Modelo:** opus · **Depende de:** F4-16 · **Propietario:** autoriza la publicación

- Revisión de seguridad completa, licencias de dependencias, historial de cambios y prueba de actualización desde una instalación anterior.
- Actualiza `AGENTS.md`, el roadmap, las decisiones y los modelos recomendados.

**Hecho cuando:** no quedan fallos importantes abiertos y el propietario ha publicado o autorizado publicar.

## Notas y pendientes

Nada todavía.
