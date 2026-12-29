# AGENTS.md

Role Manager es una web open source (MIT) y self-hosted para jugar a rol en persona: salas, hojas de personaje asistidas, manual y tablero proyectado en una TV o tablet. El público principal son **jugadores novatos**.

**Estado:** especificación terminada, sin código ni comandos. Fase actual: 0. Las tareas están en [docs/fase-0.md](docs/fase-0.md); haz la primera sin marcar, y solo esa, salvo que se te pida coordinar varias.

## Antes de empezar

- `docs/fase-N.md`: tareas de la fase actual. Es lo primero que debes leer.
- [docs/ejecucion.md](docs/ejecucion.md): modelo por tarea y reparto entre subagentes. Léelo si coordinas.
- [docs/roadmap.md](docs/roadmap.md): fases y criterios de salida. No adelantes trabajo de fases posteriores.
- [docs/requisitos.md](docs/requisitos.md): requisitos con ID y glosario.
- [docs/arquitectura.md](docs/arquitectura.md): léelo antes de tocar datos, tiempo real o sistemas de juego.
- [docs/decisiones.md](docs/decisiones.md): no reabras una decisión aceptada sin consultarlo.

## Stack

Bun 1.5+, Turborepo, Vite, React, TanStack Router y Query, shadcn/ui, Hono, Drizzle con SQLite, Better Auth, Konva y Zod.

- Usa Bun para todo: nada de npm, pnpm, yarn, Jest, Vitest, ESLint, Prettier ni Biome.
- `bun test`, `bun check` (tipos), `bun lint` y `bun fmt` son comandos de Bun desde la 1.5.
- Un único proceso, `apps/server`, sirve API, WebSockets y la web compilada. No hay Next.js ni SSR.

- Varias librerías pueden ser más recientes que tu conocimiento. Consulta su documentación actual antes de usarlas; no inventes APIs.
- Se desarrolla en Windows y se despliega en Linux: los scripts deben funcionar en ambos.

## Reglas que no se rompen

1. **Lo oculto no sale del servidor.** Filtra por audiencia (`gm`, `player`, `display`) antes de enviar, nunca en el navegador.
2. **Los permisos se comprueban en el servidor**, con las funciones de `packages/core`.
3. **Drizzle solo se usa en `packages/db`.** El resto pasa por los repositorios. PostgreSQL llegará en la fase 6 y depende de esto.
4. **Los dados se tiran en el servidor**, nunca en el navegador. La animación solo representa el resultado.
5. **Las reglas de juego viven en su paquete `system-*`**, como código puro y con tests. `core` no sabe qué es una clase de armadura.
6. **Solo contenido con licencia compatible.** De D&D, únicamente lo que está en el SRD 5.2.1. No completes reglas, conjuros ni monstruos de memoria: cópialos de la fuente.
7. **Nada debe exigir Internet** en tiempo de ejecución, salvo lo marcado como opcional (por ejemplo, YouTube).

## Convenciones

- Código, identificadores y commits en inglés; interfaz y documentación en español.
- Los textos visibles van en los ficheros de traducción, no en los componentes.
- En el código, `token` es la pieza del tablero y `character` la hoja de personaje.
- Las hojas guardan IDs estables del contenido, no nombres traducidos.
- Valida con Zod todo lo que entra: formularios, mensajes WebSocket y JSON de la base de datos.
- Si un término de juego aparece en pantalla, un novato debe poder consultar qué significa.

## Al terminar una tarea

- Ejecuta lint, formato, tipos y tests. Si algo falla o no se ha probado, dilo.
- Marca lo completado en `docs/fase-N.md` y, si procede, en el roadmap.
- Si eres un subagente, no marques ni hagas commit: lo hace quien coordina.
- Crea un commit local por tarea. No publiques ni hagas push sin permiso del propietario.
- Registra las decisiones nuevas en `docs/decisiones.md`.
- Cuando existan comandos reales, documéntalos aquí y actualiza el estado.
