# Role Manager

Role Manager es una web **open source (MIT)** y **self-hosted** para jugar a rol en persona. Ofrece salas, hojas de personaje asistidas (y en modo manual) y un tablero que se proyecta en una TV o tablet. Está pensada sobre todo para **jugadores novatos**.

## Estado

Fase 0: el proyecto está en fase de especificación y preparación del repositorio. Todavía **no hay código ejecutable**; no hay comandos de arranque ni de pruebas.

## Documentación

Toda la documentación de diseño y del plan de trabajo está en [docs/](docs/):

- [Roadmap y fases](docs/roadmap.md)
- [Requisitos](docs/requisitos.md)
- [Arquitectura](docs/arquitectura.md)
- [Decisiones](docs/decisiones.md)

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
