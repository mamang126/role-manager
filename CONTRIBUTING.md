# Cómo contribuir a Tapete

Gracias por tu interés. Antes de empezar, lee [AGENTS.md](AGENTS.md) y la documentación de [docs/](docs/).

## Idioma

- El código, los identificadores, los nombres de ficheros y los mensajes de commit van en **inglés**.
- La interfaz de usuario y la documentación van en **español**. Los textos visibles van en los ficheros de traducción, no en los componentes.

## Herramientas

El proyecto usa **Bun** (1.5 o posterior) para todo: instalar dependencias, ejecutar scripts, tests, tipos, lint y formato. No uses npm, pnpm, yarn, Jest, Vitest, ESLint, Prettier ni Biome.

## Flujo de trabajo

1. Trabaja sobre la tarea de la fase actual en [docs/](docs/) y no adelantes fases posteriores.
2. Haz un commit por cada funcionalidad o corrección, con un mensaje claro en inglés.
3. Antes de proponer cambios, ejecuta los tests, el chequeo de tipos, el lint y el formato.
4. Registra las decisiones nuevas en [docs/decisiones.md](docs/decisiones.md) en lugar de reabrir las ya aceptadas sin consultarlo.

El propietario y sus agentes suben a `main` y despliegan según [AGENTS.md](AGENTS.md#publicar-y-desplegar). Si contribuyes desde fuera, abre una pull request.

## Capturas del README

Las imágenes y los GIF de `docs/media/` no se hacen a mano: `bun run media` juega una partida inventada sobre una base de datos vacía (`apps/web/media/`) y las genera. Necesita `ffmpeg` y, como los E2E, Google Chrome. Vuelve a ejecutarlo cuando cambie la interfaz y revisa el resultado antes de subirlo.

## Laboratorio de red local (solo desarrollo, F0-8)

Páginas de prueba para la tablet y la TV. No están en la compilación de producción.

1. En la raíz del repositorio: `bun install` y después `bun run dev`.
2. Averigua la IP de la máquina en la red local (en Windows, `ipconfig`; la línea «Dirección IPv4»).
3. Desde la tablet o la TV, con la misma red Wi-Fi, abre:
   - Tablero (arrastrar fichas, zoom con dos dedos): `http://IP_DE_LA_MAQUINA:5173/lab/board`
   - Pantalla (movimientos recibidos y retraso): `http://IP_DE_LA_MAQUINA:5173/lab/display`
4. La primera vez, Windows puede pedir permiso de red para Bun y Vite. Hay que aceptarlo en redes privadas.

El puerto es el 5173 (Vite), no el `PORT` del servidor. Vite escucha en la red local (`server.host`) y reenvía `/ws/lab` al servidor, que solo lo habilita con `LAB_ENABLED=true` (`bun run dev` lo activa).

Cómo se mide el retraso en `/lab/display`: el servidor sella cada movimiento con su hora al recibirlo. La pantalla estima la diferencia de relojes con pings de ida y vuelta (sin sincronizar relojes entre dispositivos) y usa la muestra de menor RTT. El error máximo es la mitad del RTT. No incluye el tramo tablet → servidor.

## Licencia

Al contribuir aceptas que tu aportación se distribuya bajo la licencia [MIT](LICENSE) del proyecto.
