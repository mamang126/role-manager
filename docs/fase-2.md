# Fase 2: Manual

Requisitos: MA-1, MA-2, MA-3, MA-4 y MA-5. Cómo ejecutar las tareas: [ejecucion.md](ejecucion.md).

**Resultado:** las reglas se consultan en español desde el móvil.

**Regla de la fase:** el texto de reglas sale del PDF oficial por medio de un script. Ningún agente lo escribe, completa ni corrige de memoria. Si falta algo, se anota y se pregunta.

### [x] F2-1 Revisar el plan

**Modelo:** sonnet · **Depende de:** fase 1

- Contrasta este documento con el código y corrige lo que no encaje.

**Hecho cuando:** cada tarea nombra paquetes y rutas que existen o que ella misma crea.

### [x] F2-2 Elegir la fuente

**Modelo:** sonnet · **Depende de:** F2-1

- Descarga el [PDF oficial en español](https://media.dndbeyond.com/compendium-images/srd/5.2/SP_SRD_CC_v5.2.1.pdf) y anota su versión y su hash.
- Copia literalmente su aviso legal y el texto de atribución.
- Compara dos vías: extraer del PDF o partir de la [conversión a Markdown](https://github.com/alex3rq/dnd-srd-markdown-espanol). De esta, comprueba la licencia y al menos veinte fragmentos contra el PDF, con tablas incluidas.

**Hecho cuando:** la vía elegida y sus motivos constan en [decisiones.md](decisiones.md).

### [x] F2-3 Contrato `game-system` y modelo de contenido

**Modelo:** opus · **Depende de:** F2-2

- Contrato mínimo con lo que necesita esta fase: identidad del sistema, contenido y licencia. Los personajes se añaden en la fase 3.
- Esquemas Zod para condición, regla, término, especie, trasfondo, dote, clase, equipo y conjuro.
- Cada entrada lleva ID estable en inglés, texto por idioma, página de origen y referencias a otras entradas por ID.

**Hecho cuando:** tres entradas de ejemplo de cada tipo se validan, y un ID duplicado o una referencia rota fallan.

### [x] F2-4 Importador con las condiciones

**Modelo:** sonnet · **Depende de:** F2-3

- Script repetible que convierte la fuente en ficheros versionados. Empieza solo por las condiciones, de principio a fin.
- Informa de lo que no reconoce en lugar de omitirlo. Dos ejecuciones dan el mismo resultado.
- Las correcciones manuales van en un fichero aparte con su motivo.

**Hecho cuando:** están todas las condiciones, revisadas una a una contra el PDF, y el patrón está documentado para las tareas siguientes.

### [x] F2-5 Importar especies, trasfondos y dotes

**Modelo:** haiku · **Depende de:** F2-4

**Hecho cuando:** el número de entradas coincide con el índice del PDF, todo valida y se han comparado cinco entradas completas.

**Resultado:** `scripts/origins.ts` genera `content/es/{backgrounds,species,feats}.json` (4, 9 y 17 entradas).

- Trasfondos y especies se comprueban contra el índice del PDF, nombre y página; si no coinciden, la importación falla. El PDF no tiene índice de dotes: las 17 salen de las líneas «Dote de …» bajo cada título.
- Rasgos de especie: solo se separan los nombres que están en `TRAIT_IDS`, así una frase corta no se toma por un rasgo.
- Tres tablas (Ancestros dracónicos, Linajes élficos, Legados infernales) llegan mezcladas con el texto; se rehacen con correcciones con motivo (D-53). En las dos de conjuros, los de nivel 3 y 5 se asignan a cada linaje por orden, porque el PDF los imprime sin alinear con la fila.
- Comparadas a mano con el PDF: Acólito, Elfo, Tiefling, Dracónido y Mejora de característica (más los 4 trasfondos y las 17 dotes leídos contra el texto de las páginas 89 a 96).
- Esquemas: especie gana `creatureType`, `size` y `speed`; trasfondo gana `featNote` («(clérigo)»).
- `cleanPage` también quita espacios de ancho cero y une palabras partidas con guion al final de línea.

### [x] F2-6 Importar clases

**Modelo:** sonnet · **Depende de:** F2-5 · **Revisión:** sonnet

- Rasgos de nivel 1 en detalle, incluidas opciones y equipo inicial. Las tablas de niveles superiores se importan en la fase 6.

**Hecho cuando:** están todas las clases del SRD y cada una se ha comparado con el PDF.

**Resultado:** `scripts/classes.ts` genera `content/es/classes.json` con las 12 clases (nombre y página comprobados contra el índice del PDF).

- Tabla «Atributos básicos»: dado de golpe, característica principal, salvaciones, habilidades (cuántas y cuáles), armas, armaduras, herramientas y equipo inicial (opciones A, B y C). Los textos de armas, armaduras y característica principal se guardan también tal cual, porque «y» y «o» cambian el significado.
- Rasgos de nivel 1 en detalle (3 o 4 por clase). El PDF corta algunos rasgos con la tabla de niveles de la clase; el importador salta esa tabla y sigue donde vuelve la prosa.
- Los rasgos de nivel 2 en adelante, las subclases y las listas de conjuros no se importan aquí: las listas de conjuros llegan con F2-8 y las tablas de niveles con la fase 6.
- Una corrección: el PDF imprime «Amas sencillas» (falta la «r») en brujo, clérigo, hechicero y mago.
- Las referencias a estados («estado de incapacitado») se añaden a todas las entradas con `refs.ts`.
- Comparado con el PDF: las 12 tablas de atributos básicos contra el texto de cada página, y los rasgos de bárbaro, hechicero y mago leídos enteros.

### [x] F2-7 Importar equipo

**Modelo:** haiku · **Depende de:** F2-4

- Armas, armaduras, herramientas y equipo general, con números y unidades como datos, no como texto.

**Hecho cuando:** las filas importadas coinciden en número con cada tabla del PDF.

**Resultado:** `scripts/equipment.ts` genera `content/es/equipment.json`: 38 armas, 13 armaduras (con escudo), 25 herramientas y 81 objetos de aventurero (157 en total).

- Las tablas se leen con `pdftotext -table` (`loadTablePages` en `source.ts`), que mantiene cada fila en una línea. En el modo normal, las columnas de Maestría, Peso y Precio llegan desalineadas con los nombres. El número de filas se compara con el de cada mapa de IDs y cualquier diferencia hace fallar la importación.
- Números como datos: `weightKg` (los gramos se pasan a kg) y `cost { amount, coin }` con monedas `cp`, `sp`, `ep`, `gp` y `pp` (el PDF usa pc, pp, pe, po y ppt). Lo que el PDF da con palabras («Variable», «2,5 kg (llena)») se guarda en `costText` y `weightText`.
- Las propiedades de las armas se guardan como IDs y también la columna tal cual (`propertiesText`), porque lleva los alcances y el daño versátil.
- En los objetos de aventurero, el precio del título se compara con el de la tabla: si no coinciden, falla.
- Cuatro tablas dentro del texto (canalizadores arcanos y druídicos, munición y símbolos sagrados) llegan mezcladas y se rehacen con correcciones con motivo.
- No se importan monturas, vehículos, gastos de nivel de vida, comida, asalariados ni objetos mágicos: no eran parte de la tarea.
- Comparado con el PDF: una muestra de unas 15 armas y las 13 armaduras a ojo contra las tablas de las páginas 99 y 100, y el precio de cada objeto de aventurero contra la tabla de la página 103 (esto último, de forma automática). El resto de celdas se revisa en F2-10.

### [x] F2-8 Importar conjuros de nivel 0 y 1

**Modelo:** haiku · **Depende de:** F2-6

- Sigue el patrón de F2-4. Clases, tiempo, alcance, componentes, duración, concentración y tirada como datos.

**Hecho cuando:** las listas de conjuros de cada clase cuadran en ambos sentidos y se han comparado diez conjuros completos.

**Resultado:** `scripts/spells.ts` genera `content/es/spells.json` con 27 trucos y 57 conjuros de nivel 1.

- Cada conjuro se encuentra por su línea de escuela y nivel («Evocación de nivel 1 (hechicero, mago)» o «Truco de evocación (…)»), de la que salen la escuela, el nivel y las clases. Se leen los 339 conjuros del apartado para saber dónde empieza y acaba cada uno, pero solo se escriben los de nivel 0 y 1.
- Comprobación de que no falta ninguno: el número de bloques «Tiempo de lanzamiento» del apartado es igual al de títulos reconocidos (339), y un conjuro de nivel 0 o 1 sin ID conocido hace fallar la importación.
- No se pudo contrastar con las listas de conjuros de cada clase (páginas 37 a 86): las tablas están en dos columnas y, al cruzar de página, el PDF pierde el orden de las filas tanto en modo normal como en modo tabla. Se intentó y se descartó; queda para la auditoría F2-10 comprobar a mano, clase por clase, los trucos (que caben en una página).
- Datos de lanzamiento: tiempo, alcance, componentes (verbal, somático y material con su texto), duración, concentración y ritual. El texto del apartado «Con un espacio de conjuro de nivel superior» o «Mejora de truco» va a `higherLevels`.
- Comparado con el PDF: Proyectil mágico, Rayo de escarcha, Dormir y Guía, entradas enteras; y los valores de tiempo, alcance y duración de los 84, listados y revisados.

### [x] F2-9 Importar reglas y glosario

**Modelo:** haiku · **Depende de:** F2-4

- Reglas de juego, combate y magia, y el glosario. Enlaza los términos entre sí.

**Hecho cuando:** no hay referencias rotas y todos los términos del glosario del PDF están presentes.

**Resultado:** `content/es/terms.json` (141 términos) y `content/es/rules.json` (45 apartados). Código en `scripts/terms.ts`, `rules.ts`, `columns.ts` y `links.ts`.

- **Glosario.** Páginas 194 a 210 (el glosario acaba en «Vulnerabilidad»; desde la 211 empieza «Herramientas del juego», para el Director, que no se importa). Salen 158 títulos: 15 estados (ya son `condition`), 141 términos, el título de sección «Definiciones de las reglas» y la última fila de la tabla de abreviaturas, que el salto de columna convierte en un falso título. El test comprueba que el orden alfabético se mantiene salvo dos excepciones del propio PDF, y que las listas de «Acción» (12), «Área de efecto» (6) y de peligros (5) nombran entradas que existen.
- **Reglas.** Son los apartados que el índice del PDF lista dentro de «Cómo jugar» (37), «Creación de personajes» (6) y «Conjuros» (2: obtener y lanzar). Cada uno con su categoría. No se importan los apartados de «Equipo» (ya son `equipment`) ni las descripciones de conjuros (F2-8).
- **IDs** de términos y reglas: el nombre español sin tildes. Es la decisión D-54, que matiza D-52 («IDs en inglés») y sigue en estado «Propuesta»: hay que confirmarla con el propietario.
- **Enlaces.** Cada nombre entre comillas («Consulta también “Agarrado”») que coincide con un término, un estado o una regla pasa a `refs`. Dentro de «“Cómo jugar” (“Combate”)» el nombre se busca primero entre las reglas. Los demás (capítulos de otras partes, nombres de tablas) no enlazan: son 68 y la lista sale al importar.
- **Tablas de las reglas.** Las páginas son de dos columnas y las tablas, en modo normal, salen celda a celda. Se leen con `pdftotext -table`: se corta cada página en su columna izquierda y derecha, y las líneas con huecos dentro son filas (D-53). `scripts/check-rules.ts` compara las palabras de ese texto con las del modo normal, capítulo a capítulo: el script lleva la lista de diferencias esperadas (los títulos de capítulo, las cabeceras repetidas al partirse una tabla, y palabras partidas) y falla con cualquier otra.
- **Tabla a lo ancho.** «Equipo inicial a niveles superiores» (p. 27) ocupa las dos columnas sin que ningún texto cruce el hueco, así que el lector no la distingue de la prosa. Se nombra en `columns.ts` (`WIDE_TABLES`) y se coloca tras el texto de la columna izquierda; antes su tercera columna («Objetos mágicos») caía dentro de «Multiclase». `check-rules.ts` no detecta este tipo de error (cuenta palabras por capítulo): se vio al comparar con el modo normal. Las demás tablas de las páginas con dos columnas se revisaron a ojo en `rules.json`; si F2-10 encuentra otra, se añade a esa lista.
- **Correcciones.** 13 tablas del glosario y 9 de las reglas (cabeceras de dos líneas, celdas de una fila pegadas, listas en columnas) se rehacen en `source/corrections.json`, cada una con su motivo. Al generarlas se comprobó, palabra por palabra y en las dos direcciones, que no se añade ni cambia ninguna: solo se quitan cabeceras repetidas de tablas en dos grupos y se unen palabras partidas.
- **Comprobado en F2-10.** La preferencia de «Hechicero» en «Resumen de las clases» es «Poderes» también en el PDF (la palabra «Hechicero» va partida en la maquetación).

### [x] F2-10 Auditoría del contenido

**Modelo:** sonnet · **Depende de:** F2-5, F2-6, F2-7, F2-8, F2-9

- Compara con el PDF una muestra aleatoria del 10 % de cada tipo, y todos los números de clases y equipo.
- Busca restos de maquetación: guiones partidos, columnas mezcladas o tablas cortadas.

**Hecho cuando:** los fallos se han corregido en el importador, no en su salida. Si una muestra falla más del 2 %, se revisa ese tipo entero.

**Resultado:** en lugar de una muestra del 10 %, se audita el 100 % del contenido con dos scripts. No se ha corregido ninguna salida: no apareció ningún fallo real.

- `scripts/audit.ts` (texto). Cada cadena de cada entrada (cada párrafo y cada celda de tabla por separado) se corta en trozos de 30 letras y cifras y cada trozo debe aparecer en el texto del PDF en modo normal, en las páginas de la entrada. Ignora espacios, guiones y mayúsculas, así que un guion partido no oculta nada, pero una palabra cambiada, perdida o en otro apartado sí se ve. Resultado: 0 trozos sin encontrar en 484 entradas, salvo 17 casos de una lista `KNOWN` revisados a mano (celdas de tabla que el PDF parte en dos líneas, la lista de peligros derivada por corrección y tres párrafos que una tabla interrumpe en el texto normal).
- `scripts/audit-numbers.ts` (números). Para el equipo (coste con moneda, peso, dados de daño) y las clases (dado de golpe y número de habilidades) busca el nombre y el número juntos en el texto en modo tabla, de forma independiente a los importadores. Resultado: todos encontrados. Se comprobó que detecta errores con valores que existen en filas vecinas (la daga a 5 po, el arco corto a 2 kg, la espada larga a 1d6 y las herramientas de albañil a 1,5 kg): falló en los cuatro. La primera versión era más débil de lo que se creyó (una expresión regular con un carácter de retroceso en lugar de `\b` hacía que cada comprobación mirase nueve líneas); se vio al pasar el linter y se rehízo, y el peso de las herramientas se busca ahora como «Peso: N kg» a menos de cuatro líneas del nombre.
- Listas de conjuros por clase (lo que F2-8 dejó pendiente): los trucos y los conjuros de nivel 1 de las ocho clases se compararon con las listas del PDF en ambos sentidos y coinciden (el brujo tiene un nombre partido en dos líneas en el PDF, «Protección contra el bien y el mal»).
- Límites: la auditoría de texto solo prueba que cada trozo existe cerca de la página de la entrada, no que esté en el apartado correcto (eso lo cubren `check-rules.ts` y los tests de `content.test.ts`); y no detecta texto del PDF que falte en el contenido (lo cubre `check-rules.ts` para las reglas y los tests de recuento para el resto).

### [x] F2-11 Búsqueda y API del manual

**Modelo:** haiku · **Depende de:** F2-9

- Índice FTS5 que se reconstruye al arrancar si cambia el contenido. Ignora tildes y mayúsculas y busca por prefijo.
- Rutas de categorías, listado, detalle y búsqueda, con filtros de tipo, clase y nivel.

**Hecho cuando:** «vision» encuentra «visión», y los caracteres especiales de FTS5 no provocan errores.

**Resultado:**

- `packages/db/src/manual-search.ts`: adaptador FTS5 (`manualSearch` en `DatabaseHandle`). Tokenizador `unicode61 remove_diacritics 2` (ignora tildes y mayúsculas), prefijos de 2 y 3 letras indexados, el título pesa 10 veces más que el cuerpo. La consulta del usuario se reduce a palabras (letras y cifras), cada una entre comillas y como prefijo, así que `"`, `*`, `-`, `NEAR`, `:` o `AND` escritos a mano son texto normal y nunca un error de sintaxis (máximo 8 palabras, todas deben aparecer). El índice se reconstruye en una transacción solo si cambia la versión del contenido (hash de los JSON), guardada en `manual_index_state`.
- `packages/system-dnd5e/src/content.ts` (subruta `@role-manager/system-dnd5e/content`, solo servidor): `loadCatalog()` lee y valida el contenido, `summarize()` da la ficha de las listas y `searchableText()` el texto que se indexa.
- `apps/server/src/routes/manual.ts`, con sesión obligatoria (D-55, propuesta): `GET /api/manual/categories` (recuento por tipo y capítulos de reglas), `/entries?type&class&level&category` (fichas sin texto, en el orden del libro), `/entries/:type/:id` (la entrada completa, 404 si no existe) y `/search?q&type&class&level&category&limit` (por relevancia). Un filtro mal formado es 400.
- Tests: 7 del adaptador (`db`) y 8 de la API (`apps/server/src/manual.test.ts`), entre ellos «vision» encuentra «visión», nombres por prefijo y una batería de caracteres especiales de FTS5.
- Sin probar en Docker (tampoco antes): que el contenedor arranque con el índice FTS5.

### [x] F2-12 Interfaz del manual

**Modelo:** haiku · **Depende de:** F2-11

- Categorías, listados con filtros, detalle y búsqueda siempre a mano. Las tablas se leen en móvil.
- El texto se muestra sin insertar HTML sin sanear.

**Hecho cuando:** se llega a cualquier conjuro en tres toques o menos y cada entrada tiene su URL.

**Resultado:** `apps/web/src/features/manual/`, con los textos en `i18n/es.ts` (`manual.*`).

- Rutas (con sesión): `/manual` (categorías), `/manual/buscar?q=`, `/manual/$tipo` (listado con filtros en la URL: nivel y clase en conjuros, capítulo en reglas, categoría en dotes, tipo en equipo) y `/manual/$tipo/$id` (cada entrada tiene su URL). El enlace «Manual» está en la navegación y el cuadro de búsqueda en todas las páginas del manual.
- Un conjuro está a tres toques: Manual, Conjuros, el conjuro (lo comprueba `e2e/z-manual.e2e.ts` en una pantalla de 360 px, junto con la búsqueda «vision» y que ninguna página se ensanche).
- `blocks.ts` convierte el texto plano en párrafos, listas, subtítulos y tablas (D-53); `RichText.tsx` lo pinta siempre como texto de React, nunca como HTML. Las tablas se desplazan dentro de su caja (región enfocable con nombre) y no ensanchan la página. Los subtítulos se deducen (línea corta sin puntuación final ni conector al final); es una heurística solo de legibilidad, probada contra todo el contenido a ojo.
- `EntryView.tsx` muestra cada tipo con sus datos (conjuro, clase, especie, trasfondo, dote, equipo) y «Véase también» con las referencias de la entrada.
- Nombres de IDs (características, habilidades, escuelas, tipos de daño, maestrías): `content/es/vocabulary.json`, generado por el importador (`scripts/vocabulary.ts`) invirtiendo las mismas tablas con las que lee el PDF, y servido en `/api/manual/vocabulary`. Un test comprueba que cubre todo ID que usan las entradas. Las etiquetas de categorías de armas y armaduras («Sencilla», «Marcial», «Ligera»…) y de los tipos de entrada están escritas en `es.ts`.
- Los nombres entre comillas que son términos se marcan dentro del texto (F2-13).

### [x] F2-13 Explicación al tocar un término

**Modelo:** sonnet · **Depende de:** F2-12

- Componente que marca un término y abre su resumen en un panel, sin salir de la pantalla. Permite seguir a otros términos y volver.
- Es reutilizable: la hoja de personaje dependerá de él.

**Hecho cuando:** funciona con toque, teclado y lector de pantalla.

**Resultado:** `apps/web/src/features/manual/` (`quotes.ts`, `TermPanel.tsx`).

- `TermPanelProvider` está montado en `AppShell` (todas las pantallas autenticadas o no). Hay tres piezas reutilizables: `TermText` (un texto con los nombres entre comillas y los estados que apuntan a una de las `refs`, como botones), `Term` (`<Term entry="term/iniciativa">Iniciativa</Term>`, para etiquetas que no van entre comillas, como las de la hoja de personaje) y `useTermPanel()`. `RichText` usa `TermText` en párrafos, listas y celdas de tabla de todo el manual y `EntryView` usa `Term` en las etiquetas con entrada de glosario (Alcance, Concentración, Ritual, Dados de golpe, Tamaño, Velocidad, Clase de armadura, Daño, Habilidades…).
- `quotes.ts` repite en el cliente la regla de enlazado del importador (`scripts/links.ts`: condición, término y regla en ese orden; dentro del paréntesis tras un capítulo, primero la regla; forma femenina de las condiciones; sufijo `[…]` ignorado), limitada a las `refs` de la entrada, así que una cita es tocable justo cuando el importador la enlazó. Los estados que el texto nombra sin comillas («el estado de incapacitado») también son tocables: `quotes.ts` repite el patrón de `scripts/conditions.ts`. Se comprobó contra todo el contenido: 208 referencias (términos, reglas y estados), 204 alcanzables desde el texto; las 4 restantes son la dote de un trasfondo, que ya se muestra como enlace en su ficha.
- El panel es un `<dialog>` nativo modal: atrapa el foco, se cierra con Escape o tocando fuera, oculta la página a los lectores de pantalla y devuelve el foco al término que lo abrió. Muestra tipo, nombre y los tres primeros párrafos (sin tablas), con «Ver entrada completa» y «Atrás» cuando se ha encadenado un término desde otro. Los textos están en `manual.panel.*`.
- Probado en `e2e/z-manual.e2e.ts` con el teclado (Enter abre, Escape cierra y el foco vuelve, el panel tiene nombre de diálogo, la URL no cambia, «Ver entrada completa» navega) y con 5 tests de `quotes.test.ts` (6 con los estados). También se prueba que una etiqueta («Alcance») y un estado sin comillas abren el panel.
- **Límite frente al criterio del roadmap** («cualquier término de la hoja de personaje se puede consultar en un toque»): la hoja aún no existe y el mecanismo está listo, pero varias etiquetas que llevará no tienen entrada de glosario: «Dados de golpe» (el término es «Dados de puntos de golpe»), «CD de salvación de conjuros», «Bonificador de ataque de conjuros», «Espacios de conjuro», «Conjuros preparados», «Lanzamiento de conjuros», «Aptitud mágica», «Bonificador por competencia» (solo existe la regla «Competencia»), «Modificador por característica», «Característica principal», «Rasgos de clase», «Trasfondo», «Especie», «Dote», «Idiomas», «Nivel», «Armas» y «Equipo». Algunas tienen texto en una regla («Espacios de conjuro» en «Lanzar conjuros») y bastará que la fase 3 las enlace a ella con `<Term entry="rule/…">`; las demás no están en el glosario del PDF y habrá que decidir qué enseñar.
- No se ha probado con un lector de pantalla real, solo con los roles y nombres accesibles que expone Playwright, ni el encadenado de varios términos («Atrás») de extremo a extremo.

### [x] F2-14 Guía «Tu primera partida»

**Cerrada el 31-12-2026:** el propietario confirmó que lo ha probado y funciona.

**Modelo:** sonnet · **Depende de:** F2-13 · **Propietario:** la lee y la aprueba

- Qué es una partida, qué hace cada uno, cómo se tira, qué pasa en un turno y qué llevar. Menos de diez minutos de lectura.
- Texto propio que enlaza a las reglas y no las contradice.

**Hecho cuando:** cada afirmación de reglas enlaza a su entrada y el propietario la aprueba.

**Resultado (a la espera de la aprobación del propietario; por eso la casilla sigue sin marcar):**

- `packages/system-dnd5e/guide/es.json`: 7 secciones y unas 870 palabras (menos de 5 minutos a 200 palabras por minuto): qué es una partida, tu personaje, las seis características, cómo se tira un dado, un turno de combate, puntos de golpe y descansos, qué llevar. Texto del proyecto (MIT), no extraído del PDF.
- Cada enlace `[texto](tipo/id)` lleva a la entrada del manual donde está escrita la regla. `loadGuide()` falla al arrancar el servidor si un enlace no existe, y un test lo comprueba. Todas las secciones que enuncian reglas tienen enlaces; la última (qué llevar) es consejo práctico.
- Las afirmaciones de reglas se redactaron a partir del texto importado de `rules.json` y `terms.json` (estructura de turnos, pruebas con d20, ventaja y desventaja, iniciativa, acciones, crítico, descansos, puntos de golpe), no de memoria. Aun así, **debe leerla el propietario** contra el PDF: el test garantiza que los enlaces existen, no que la frase resuma bien la regla.
- Se sirve en `/api/manual/guide` y se ve en `/manual/guia`, con una tarjeta destacada al principio del manual. Probado en `e2e/z-manual.e2e.ts` (se abre desde el manual y un enlace lleva a «Ventaja y desventaja»).

### [x] F2-15 Licencias y atribución

**Modelo:** haiku · **Depende de:** F2-2, F2-12

- Página accesible sin iniciar sesión con la atribución literal de F2-2, el aviso de que el contenido se ha adaptado y las licencias de terceros.
- Fichero de avisos en el repositorio que separa el código MIT del contenido CC-BY-4.0.

**Hecho cuando:** el texto coincide carácter a carácter con el aviso legal guardado.

**Resultado:**

- `/licencias` (`apps/web/src/features/legal/LegalPage.tsx`), sin sesión, con enlace en el pie de todas las páginas. Incluye los ficheros `attribution.es.txt` y `legal-notice.es.txt` tal cual (importación `?raw` de Vite, no copias), el aviso de que el contenido se ha adaptado y la nota sobre el código y las dependencias.
- `e2e/legal.e2e.ts` compara el texto de la página con los dos ficheros carácter a carácter (incluidos los guiones no separables del original).
- `NOTICE.md` en la raíz: separa el código (MIT), el contenido (CC-BY-4.0, con la atribución literal y lo que se ha cambiado) y las 28 dependencias directas con la licencia que declara cada paquete instalado (generada leyendo su `package.json`; no incluye las indirectas, que se pueden ver en `bun.lock`).
- Sin revisar por un abogado: el texto de «Qué se ha cambiado» es del proyecto; conviene que el propietario lo lea. No se añade ninguna frase sobre Wizards aparte de la atribución literal, porque el aviso legal pide no incluir más reconocimientos a Wizards.

### [x] F2-16 Cierre

**Cerrada el 31-12-2026:** el propietario confirmó que lo ha probado y funciona.

**Modelo:** haiku · **Depende de:** F2-10, F2-13, F2-14, F2-15

- Prueba de extremo a extremo de búsqueda y explicación. Actualiza `AGENTS.md`, el roadmap y las decisiones. Ajusta los modelos de [ejecucion.md](ejecucion.md) con lo observado.

**Hecho cuando:** se cumplen los criterios de la fase 2 del [roadmap](roadmap.md).

**Resultado (parcial; la casilla se marca cuando el propietario apruebe la guía):**

- E2E de búsqueda y explicación: `z-manual.e2e.ts` (conjuro en tres toques, «vision» encuentra «visión», tablas dentro de su caja, panel de términos con teclado y foco, guía) y `legal.e2e.ts`.
- `AGENTS.md` (estado y mapa de la fase 2), `docs/roadmap.md` y `docs/ejecucion.md` actualizados. Decisiones nuevas: D-54 (IDs españoles en glosario y reglas) y D-55 (manual con sesión y FTS5 aislado), ambas como «Propuesta».
- Comprobaciones de cierre en local: lint, formato, tipos, 281 tests de paquetes y servidor y 12 E2E pasan.
- **Pendiente del propietario:** leer y aprobar la guía; confirmar o rechazar D-54 y D-55; leer el texto «Qué se ha cambiado» de `NOTICE.md`; decidir si se publica.
- **Sin probar:** Docker (`docker compose up`), el CI de GitHub con los cambios de esta fase y el manual en un móvil real (solo en Chromium con 360 px).

## Notas y pendientes

- F2-1: el plan encaja con el código. Paquetes que crea la fase: `packages/game-system` (contrato), `packages/system-dnd5e` (contenido, esquemas, importador y búsqueda de contenido) y rutas en `apps/server/src/routes/manual.ts`. Contenido en `packages/system-dnd5e/content/es/<tipo>.json`; importador en `packages/system-dnd5e/scripts/`; correcciones manuales en `packages/system-dnd5e/source/corrections.json`. La web consume la API en `apps/web/src/features/manual/`.
- F2-2: ver D-51 y `packages/system-dnd5e/source/SOURCE.md`. El importador necesita `pdftotext` de Xpdf 4.x, porque F2-7 y F2-9 usan su opción `-table` (no se ha probado con poppler); en Windows lo trae Git for Windows (`/mingw64/bin`). Solo hace falta para regenerar el contenido: el JSON está versionado. El PDF no se guarda en el repositorio: se descarga a `.cache/` (ignorado) y se comprueba su hash.
- F2-4: importador en `packages/system-dnd5e/scripts/` (patrón en `scripts/README.md`). Condiciones: las 15 que lista la entrada «Estado» del glosario, páginas 194 a 205 del PDF, dos ejecuciones idénticas. Revisión una a una: el texto de cada una se leyó entero y se comparó con la conversión de terceros: 14 de 15 son idénticas; en «Cansancio» la conversión escribe «terminara» sin tilde y el PDF dice «terminará» (el importador coincide con el PDF). El PDF une en una línea los párrafos de efectos de cinco estados (agarrado, aturdido, incapacitado, paralizado y petrificado): se separan con 14 correcciones en `source/corrections.json`, cada una con su motivo. Las referencias entre estados se detectan por texto («estado de incapacitado»).
- El importador usa los mismos números de página que el PDF impreso: la página PDF y la impresa coinciden.
