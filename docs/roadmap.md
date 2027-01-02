# Roadmap

Cada fase deja algo que se puede usar y se cierra al cumplir sus criterios de salida. El tamaño es relativo entre fases, no una estimación de tiempo. Los IDs remiten a [requisitos.md](requisitos.md).

Cada fase tiene su plan detallado en `fase-N.md`, con tareas, dependencias y modelo recomendado. Cómo ejecutarlas: [ejecucion.md](ejecucion.md).

| Fase                               | Resultado                                             | Tamaño | Versión       |
| ---------------------------------- | ----------------------------------------------------- | ------ | ------------- |
| [0. Cimientos](fase-0.md)          | El proyecto arranca, se prueba y se despliega         | M      |               |
| [1. Usuarios y salas](fase-1.md)   | El grupo entra en una sala                            | M      |               |
| [2. Manual](fase-2.md)             | Las reglas se consultan desde el móvil                | L      |               |
| [3. Personajes y dados](fase-3.md) | Un novato crea su personaje y tira desde él           | L      |               |
| [4. Tablero](fase-4.md)            | El máster dirige y la TV lo muestra                   | L      | **0.1 (MVP)** ✓ |
| [5. Partida en vivo](fase-5.md)    | Ayuda de turno, combate, y dados y contenido en la TV | L      | 0.2           |
| [6. Campañas](fase-6.md)           | Subida de nivel, notas, exportación y PostgreSQL      | L      | 1.0           |
| [7. Ampliaciones](fase-7.md)       | Pathfinder 2e, chat de IA y juego online              | L      | Posterior     |

Manual y personajes van antes que el tablero por decisión del propietario (D-16): la prioridad es ayudar a los novatos.

## Fase 0: Cimientos

- [x] Actualizar Bun a la 1.5 y fijar la versión en el proyecto
- [x] Repositorio git, licencia MIT, `README` y guía de contribución
- [x] Monorepo con Turborepo, TypeScript estricto, `bun lint` y `bun fmt`
- [x] `apps/server` con Hono, una ruta de API y un WebSocket de ida y vuelta
- [x] `apps/web` con Vite, TanStack Router, shadcn/ui y textos externalizados
- [x] `packages/db` con SQLite, migraciones y una tabla de ejemplo
- [x] CI: lint, formato, tipos, tests y compilación (pasa en GitHub)
- [x] Imagen Docker y `docker compose`

El detalle y el orden están en [fase-0.md](fase-0.md).

**Pruebas técnicas, en cuanto haya servidor y web:**

1. Un solo proceso Hono en Bun sirviendo la web compilada, la API, Better Auth y el WebSocket.
2. Konva moviendo fichas con fluidez en una tablet Android.
3. Enviar una página a la TV desde Android y desde una pestaña de Chrome: comprobar retraso, nitidez y si la pantalla se apaga.

**Se cierra cuando:** `docker compose up` arranca la aplicación, CI pasa y los resultados de las pruebas están en [decisiones.md](decisiones.md).

## Fase 1: Usuarios y salas

US-1 a US-4 y SA-1 a SA-3.

- [x] Registro, sesión y panel básico de administración
- [x] Crear salas e invitar por enlace y QR
- [x] Permisos en `core`, con tests por rol

**Se cierra cuando:** una persona sin cuenta escanea un QR, se registra y aparece en la sala, y nadie puede acceder a una sala ajena.

## Fase 2: Manual

MA-1 a MA-5.

- [x] Primera versión del contrato `game-system`
- [x] Importar el SRD 5.2.1 en español a datos estructurados
- [x] Navegación, búsqueda y ayudas emergentes
- [x] Guía «Tu primera partida»
- [x] Página de licencias y atribución

**Orden de importación:** primero lo que necesita un personaje de nivel 1 (clases, especies, trasfondos, dotes, equipo y conjuros de nivel bajo); después las reglas de juego; el bestiario espera a la fase 5.

**Se cierra cuando:** cualquier término de la hoja de personaje se puede consultar en un toque y el contenido importado se ha revisado contra el PDF.

## Fase 3: Personajes y dados

PE-1 a PE-7, PE-10 y DA-1 a DA-8.

- [x] Motor de cálculo de nivel 1 con desglose
- [x] Asistente con recomendaciones y borradores
- [x] Hoja para móvil, usable durante la partida
- [x] Personajes pregenerados
- [x] Motor de tiradas en el servidor, historial de la sala y tiradas ocultas
- [x] Dados: primero el flujo completo en 2D, después la versión 3D

**Se cierra cuando:** una persona que nunca ha jugado crea un personaje válido sin preguntar a nadie, probado con al menos dos novatos reales, los cálculos coinciden con ejemplos hechos a mano para cada clase, y los dados 3D van fluidos en un móvil Android de gama media.

## Fase 4: Tablero → MVP

TA-1 a TA-8, PA-1 y SA-4.

- [x] Subida de mapas y ajuste de cuadrícula
- [x] Generadores de reino, de pueblo o ciudad y de mazmorra al crear una escena (TA-11, D-81, D-83 y D-84; añadidos antes de la fase 5). La mazmorra trae su propia niebla de guerra por salas
- [x] Del reino a sus lugares: cada ciudad, pueblo, ruina, torre o cueva genera su propio mapa, enlazado (D-85; añadido antes de la fase 5)
- [x] Fichas, dibujo y escenas
- [x] Sincronización, reconexión y vistas por audiencia
- [x] Emparejamiento y modo pantalla completa
- [x] Presencia en la sala y pruebas de fugas y rendimiento
- [x] Guía de instalación y de copias de seguridad

**Se cierra cuando:** se juega una sesión real completa con una TV o tablet, y los tests demuestran que nada oculto sale del servidor.

## Rediseño de la interfaz

Antes de la fase 5, a petición del propietario. Tareas en [rediseno.md](rediseno.md).

- [x] Colores y piezas comunes
- [x] Hoja de personaje
- [x] Tablero del máster
- [x] Sala
- [x] Asistente de personajes

**Se cierra cuando:** todas las pantallas siguen el diseño nuevo sin perder funciones y el propietario las ha probado.

**Cerrado el 02-01-2027:** el propietario lo ha probado y lo da por bueno.

## Fase 5: Partida en vivo

PV-2 a PV-4, PA-2 a PA-5, DA-9, DA-10, TA-9 y TA-10.

- [ ] Dados lanzados desde el móvil que ruedan en la TV
- [x] Iniciativa y turnos, visibles en la pantalla
- [x] Ayuda «¿Qué puedo hacer en mi turno?» a partir de la hoja
- [ ] Enviar a la pantalla imágenes, GIF, pistas de texto, vídeos de YouTube y tiradas (las tiradas ya se ven, D-77)
- [x] Bestiario y enemigos con puntos de golpe
- [ ] Niebla de guerra, medición y áreas

**Se cierra cuando:** un combate completo se dirige sin papel y un novato resuelve su turno con la ayuda.

## Fase 6: Campañas

PE-8, PE-9, PV-5, PV-6, US-5 y NF-1.

- [ ] Subida de nivel hasta 20
- [ ] PostgreSQL opcional: segundo esquema, migraciones y los mismos tests contra ambos motores
- [ ] Aventura de ejemplo escrita por el proyecto (deseable)
- [ ] Contenido propio: objetos, conjuros y enemigos
- [ ] Notas del máster y diario compartido
- [ ] Exportación a PDF y JSON
- [ ] SMTP opcional

**Se cierra cuando:** una campaña puede continuar durante meses sin herramientas externas.

## Fase 7: Ampliaciones

Se prioriza con lo aprendido jugando:

- **Pathfinder 2e:** segundo sistema; pondrá a prueba el contrato `game-system`.
- **Chat de IA:** respuestas sobre reglas citando la entrada del manual. Opcional por instancia y con clave propia, para no romper el uso sin Internet.
- **Google Cast integrado:** botón de enviar sin duplicar pantalla, si compensa registrar el receptor.
- **Juego online:** jugadores que mueven su ficha desde casa.
- **Vampiro y otros:** motor y hoja vacía; su contenido solo si la licencia lo permite.

## Riesgos

| Riesgo                                          | Mitigación                                                                   |
| ----------------------------------------------- | ---------------------------------------------------------------------------- |
| Convertir el SRD cuesta más de lo previsto      | Importar por partes, empezando por el nivel 1                                |
| Añadir PostgreSQL después sale caro             | Drizzle aislado en `packages/db` y reglas de portabilidad desde el principio |
| `bun lint` y `bun fmt` son muy recientes        | Fijar la versión de Bun; Biome como alternativa                              |
| Diseñar un motor universal demasiado pronto     | Generalizar con Pathfinder, no antes                                         |
| El envío a la TV va con retraso o mala calidad  | Probarlo en la fase 0; alternativa: portátil por HDMI                        |
| El máster duplica su pantalla y revela secretos | Vista `/display` separada y advertencia en la interfaz                       |
| Los dados 3D van lentos o retrasan la fase 3    | Hacer antes la versión 2D, que sirve por sí sola                             |
| El grupo pide clases o razas fuera del SRD      | Explicar el límite y ofrecer contenido propio en la fase 6                   |
