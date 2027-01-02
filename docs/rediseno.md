# Rediseño de la interfaz

Mejora de usabilidad y aspecto antes de la fase 5, pedida por el propietario el 01-01-2027. No cambia reglas ni permisos. Requisitos: NF-5 y NF-6. Cómo ejecutar las tareas: [ejecucion.md](ejecucion.md).

**Resultado:** el tablero, la hoja, la sala y el asistente se usan con menos pasos y menos recuadros, en móvil, tablet y ordenador.

**Cerrado el 02-01-2027:** el propietario lo ha probado y lo da por bueno.

Decisiones: D-86 a D-89 en [decisiones.md](decisiones.md). Las propuestas se aprobaron sobre mockups que no están en el repositorio; lo que importa de ellos está escrito en cada tarea.

Cada tarea actualiza sus tests E2E, se prueba a 360 px y en escritorio, y se sube por separado.

### [x] R-1 Colores y piezas comunes

- Paleta «Tapete», oscura y clara, con un test de contraste WCAG AA.
- Botones con relleno en vez de borde, campos con borde visible e iconos de `lucide-react`.
- Cabecera en una línea también en el móvil. Administración, tema y salir pasan al menú de la cuenta.

**Hecho cuando:** ninguna pantalla desborda a 360 px y el test de contraste pasa en los dos temas.

### [x] R-2 Hoja de personaje

**Depende de:** R-1

- Cabecera compacta con barra de vida. Al tocarla se abre un panel para daño, curación, temporales y descansos, que dice cómo quedará la vida antes de aplicar.
- El botón es la tirada: «Atacar +5» y «2d6 +3», sin un recuadro para el número y otro para el dado. El desglose de cada número se sigue pudiendo consultar.
- Habilidades: las que tienen competencia van primero y toda la fila tira.
- Conjuros agrupados por lo que cuestan. «Lanzar» descuenta el espacio, avisa y se puede deshacer (D-88).
- Icono «?» que subraya los términos que se pueden consultar; activado la primera vez (D-87).
- En tablet y ordenador, tres columnas en lugar de la del móvil.

**Hecho cuando:** en un móvil se ven la vida y los ataques sin desplazarse, y atacar cuesta dos toques o menos.

**Resultado:** un conjuro con usos propios (Iniciado en la magia, por ejemplo) gasta primero su uso y después un espacio, como dice la dote. Los espacios también se gastan y recuperan a mano.

### [x] R-3 Tablero del máster: estructura

**Depende de:** R-1

- El mapa ocupa la pantalla. Herramientas junto a él: Mover, Fichas, Dibujar y la propia del mapa (Niebla en una mazmorra, Lugares en un reino).
- Arriba, el árbol de escenas con miniaturas, el camino hasta la escena y qué está viendo la pantalla.
- A la derecha, «Mesa» (vida de los personajes y tiradas) y una pestaña que depende de la escena.

**Hecho cuando:** se prepara y se muestra una escena sin pasar por más de un panel, y nada de lo que hoy se puede hacer se ha perdido.

**Resultado:** solo la escena abierta enseña su miniatura; las demás llevan un icono según su tipo, porque el servidor solo sirve la imagen de la escena abierta o mostrada.

### [x] R-4 Tablero del máster: fichas y lugares

**Depende de:** R-3

- Al tocar una ficha salen junto a ella ocultar, tamaño, color y borrar.
- Al tocar un lugar del reino sale su ficha, con un botón para entrar en su mapa o generarlo.
- Botón que pone o quita la ficha del grupo en los mapas de reino (D-89).

**Hecho cuando:** ocultar una ficha cuesta dos toques y todo se puede hacer también con el teclado.

**Resultado:** la ficha del grupo se reconoce por su nombre («El grupo») y por no tener personaje: no ha hecho falta cambiar la base de datos. Si se renombra, el botón pone otra y no borra la renombrada.

### [x] R-5 Sala

**Depende de:** R-1

- Pestañas «Jugar» (personajes, dados, tiradas, conectados) y «Preparar la mesa» (invitar, pantallas, primera escena, miembros y ajustes).

**Hecho cuando:** un jugador no ve nada que solo sirva al máster y tirar un dado no obliga a desplazarse.

### [x] R-6 Asistente y listado de personajes

**Depende de:** R-1

- Las opciones en cuadrícula, con la elegida explicada al lado. Las clases, de más fácil a más difícil.

**Hecho cuando:** las doce clases se comparan en una pantalla de ordenador.

**Resultado:** la dificultad es la de la tabla del SRD. El listado no enseña el nivel porque la API no lo envía; hoy todos son de nivel 1.

## Más adelante

- Marcar lugares en una ciudad, con notas del máster y mapas dentro. Aplazado por el propietario el 01-01-2027; necesita una migración.
