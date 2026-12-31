# Role Manager

Role Manager es una web **open source (MIT)** y **self-hosted** para jugar a rol en persona. Ofrece salas, hojas de personaje asistidas, manual y un tablero que se proyecta en una TV o tablet. Está pensada sobre todo para **jugadores novatos**.

## Estado

Versión **0.1.0**: usuarios y salas, manual del SRD 5.2.1 en español, personajes de nivel 1 con dados, y tablero proyectado en una TV o tablet. Lo que incluye y sus limitaciones están en el [historial de cambios](CHANGELOG.md); lo que viene, en el [roadmap](docs/roadmap.md).

## Documentación

Toda la documentación de diseño y del plan de trabajo está en [docs/](docs/):

- [Roadmap y fases](docs/roadmap.md)
- [Requisitos](docs/requisitos.md)
- [Arquitectura](docs/arquitectura.md)
- [Decisiones](docs/decisiones.md)
- [Instalar, actualizar y copias de seguridad](docs/instalacion.md)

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

Distribuido bajo licencia MIT. Consulta [LICENSE](LICENSE).

## Contribuir

Consulta [CONTRIBUTING.md](CONTRIBUTING.md).

## Docker (autoalojamiento)

Requisitos: Docker con Compose v2. La imagen se construye desde el propio repositorio.

1. Crea tu fichero de configuración a partir de la plantilla y ajústalo (no lo subas nunca a git):
   - PowerShell o Git Bash: `cp apps/server/.env.example .env`
   - Cambia `BETTER_AUTH_SECRET` por un valor de al menos 32 caracteres.
   - Pon en `PUBLIC_URL` la dirección pública de la instancia (por ejemplo `http://localhost:3000`).
   - Opcional: `HOST_PORT` para cambiar el puerto del ordenador (por defecto 3000).
2. Arranca la aplicación en segundo plano: `docker compose up -d --build`
3. Comprueba que está sana:
   - `docker compose ps` debe mostrar `healthy` en la columna de estado (tras unos segundos).
   - O directamente: `curl http://localhost:3000/api/health` (debe responder correctamente).
4. Para ver los registros: `docker compose logs -f app`. Para parar: `docker compose down`.

Guía completa para no programadores (otros dispositivos, HTTPS, actualizar, copias de seguridad): [docs/instalacion.md](docs/instalacion.md).

La base de datos SQLite se guarda en el volumen `role-manager-data` (dentro del contenedor, en `/app/data`). Sobrevive a `docker compose up -d --build` y a `docker compose down`. Solo se pierde si borras el volumen con `docker compose down -v`.
