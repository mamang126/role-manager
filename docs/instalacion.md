# Instalar y mantener Role Manager

Guía para quien no programa. Hay dos caminos: **Docker** (más simple si ya lo usas) o **Bun** (sin Docker). Elige uno y sigue solo ese.

Los comandos se escriben en una terminal (en Windows, PowerShell; en Linux o macOS, la terminal) y, salvo que se diga otra cosa, **desde la carpeta del proyecto**.

## 1. Instalar

### Camino A: Docker

Necesitas Docker con Compose v2 y Git.

1. Descarga el proyecto: `git clone <dirección-del-repositorio> role-manager` y entra: `cd role-manager`.
2. Crea tu configuración: `cp apps/server/.env.example .env`.
3. Abre `.env` con un editor de texto y cambia dos líneas (ver «Configuración» abajo): `BETTER_AUTH_SECRET` y `PUBLIC_URL`.
4. Arranca: `docker compose up -d --build`. La primera vez tarda unos minutos.
5. Comprueba: `docker compose ps` debe mostrar `healthy` tras unos segundos.
6. Abre en el navegador la dirección que pusiste en `PUBLIC_URL`. La **primera cuenta que se registra es la del administrador**.

Para parar: `docker compose down` (no borra los datos). Para ver los registros: `docker compose logs -f app`. **No uses `docker compose down -v`: borra todos los datos.**

### Camino B: Bun

Necesitas Git y Bun 1.5 o posterior ([bun.sh](https://bun.sh)).

1. Descarga el proyecto: `git clone <dirección-del-repositorio> role-manager` y entra: `cd role-manager`.
2. Instala las dependencias: `bun install --frozen-lockfile`.
3. Crea tu configuración: `cp apps/server/.env.example .env` y edítala (ver «Configuración»).
4. Compila la web: `bun run build`.
5. Arranca el servidor: `bun run start`. Debe escribir `Role Manager listening on ...`.
6. Abre en el navegador la dirección de `PUBLIC_URL`. La primera cuenta que se registra es la del administrador.

Para parar el servidor, pulsa `Ctrl+C` en esa terminal. Mientras la terminal esté cerrada, la aplicación no funciona. La base de datos queda en `data/role-manager.db`.

### Configuración (`.env`)

| Variable             | Qué poner                                                                                                         |
| -------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET` | Una clave larga y al azar (mínimo 32 caracteres). Genérala con `bun -e "console.log(crypto.randomUUID()+crypto.randomUUID())"`. No la compartas. El valor de ejemplo (que empieza por `change-me`) no arranca: el servidor se niega a iniciarse hasta que lo cambies. |
| `PUBLIC_URL`         | La dirección exacta que escribirás en el navegador (ver la sección siguiente).                                    |
| `HOST_PORT`          | Solo Docker: puerto del ordenador (por defecto 3000).                                                             |
| `PORT`               | Solo Bun: puerto del servidor (por defecto 3000). En Docker no lo cambies.                                        |
| `GIPHY_API_KEY`      | Opcional. Con ella el máster puede buscar GIF y ponerlos en el tablero (pestaña «Dibujo»). Se crea en [developers.giphy.com](https://developers.giphy.com/dashboard/): elige «API» (no «SDK»). La clave nueva admite 100 peticiones por hora. Necesita Internet en el dispositivo del máster y en la pantalla, que hablan directamente con GIPHY. |

Guarda una copia de tu `.env` en un lugar seguro (no dentro del repositorio ni en la nube pública): la copia de seguridad de la sección 4 **no incluye** `.env`.

## 2. Abrir la aplicación desde otros dispositivos

Para jugar, el máster usa una tablet o el móvil y la TV muestra el tablero. Todos deben estar en la **misma red Wi-Fi** que el ordenador donde corre Role Manager.

1. Averigua la dirección del ordenador en la red: en Windows, `ipconfig` y la línea «Dirección IPv4»; en Linux, `hostname -I`. Será algo como `192.168.1.40`.
2. Pon esa dirección en `PUBLIC_URL`, con el puerto: `PUBLIC_URL=http://192.168.1.40:3000`.
3. Reinicia: Docker, `docker compose up -d`; Bun, `Ctrl+C` y de nuevo `bun run start`.
4. En el otro dispositivo, escribe esa misma dirección en el navegador.
5. La primera vez, Windows puede preguntar si permites a Bun o a Docker usar la red. Acepta en redes privadas. Si no, el firewall bloquea el acceso desde fuera.

**`PUBLIC_URL` debe ser idéntica a la dirección que escribes en el navegador** (mismo `http` o `https`, misma dirección, mismo puerto). El servidor rechaza las acciones que llegan desde otra dirección. Si ves el mensaje «Abre la aplicación desde la dirección que configura el administrador (PUBLIC_URL)», es esto: o bien abres la web con una dirección distinta (por ejemplo `localhost` en lugar de `192.168.1.40`) o bien `PUBLIC_URL` no coincide. Corrige `.env` o escribe la dirección correcta, y reinicia si cambiaste `.env`.

Si el router le da otra dirección al ordenador, la web dejará de funcionar con la antigua: actualiza `PUBLIC_URL`. Lo más cómodo es reservar una dirección fija para el ordenador en el router.

## 3. HTTPS (opcional)

Sin HTTPS todo funciona en tu red, con una limitación: el navegador **no deja mantener la pantalla encendida** (importante en la tablet o la TV que proyecta). Sin HTTPS, ajusta en el propio dispositivo que la pantalla no se apague mientras juegas.

Si tienes un dominio y quieres HTTPS, la forma más simple es poner por delante un servidor que lo gestione, como [Caddy](https://caddyserver.com), que obtiene el certificado solo:

1. Instala Caddy y crea un fichero `Caddyfile` con: `rol.tudominio.com { reverse_proxy localhost:3000 }`.
2. En `.env`: `PUBLIC_URL=https://rol.tudominio.com` y `TRUST_PROXY=true`.
3. Reinicia Role Manager y arranca Caddy: `caddy run`.

`TRUST_PROXY=true` solo se pone detrás de un proxy tuyo: la aplicación se cree la IP que este le indica. Si usas Docker y el proxy está en el mismo ordenador, cambia en `docker-compose.yml` el puerto por `"127.0.0.1:3000:3000"` para que solo se pueda entrar a través del proxy.

Si además publicas la aplicación a través de Cloudflare (túnel o proxy), añade `CLIENT_IP_HEADER=cf-connecting-ip`. Sin ello, alguien puede falsificar su IP y saltarse el límite de intentos por dirección.

Al margen de la IP, cada cuenta admite 10 intentos fallidos de entrada cada 15 minutos. Esta parte no se ha probado en esta guía con un dominio real. En una red local sin dominio no hay una opción sencilla; usa HTTP.

## 4. Copias de seguridad

Una copia contiene la base de datos y las imágenes subidas. **No copies el fichero `role-manager.db` a mano mientras el servidor funciona**: puede quedar a medias y la copia no sirve. Usa siempre estos comandos, que son seguros con el servidor en marcha.

Una copia es una carpeta con tres cosas: `role-manager.db`, `assets` y `manifest.json`. Cópiala entera.

### Hacer una copia

- Bun: `bun run backup`. Crea una carpeta en `data/backups/` con la fecha y la hora, y escribe su ruta. Para elegir otra carpeta (que no exista o esté vacía): `bun run backup D:/copias/lunes`.
- Docker:
  1. `docker compose exec app bun apps/server/src/cli/backup.ts`. Escribe la ruta dentro del contenedor, por ejemplo `/app/data/backups/20260101-120000`.
  2. Sácala al ordenador: `docker compose cp app:/app/data/backups ./copias`.

Al terminar, el comando dice cuántas tablas, filas e imágenes ha copiado. **Guarda la copia fuera del ordenador** (un disco externo o una nube) y haz una antes de cada actualización y después de cada sesión importante.

### Restaurar una copia

1. **Para el servidor** (Bun: `Ctrl+C`; Docker: `docker compose stop`).
2. Restaura:
   - Bun: `bun run restore data/backups/20260101-120000`.
   - Docker (con `<copia>` la carpeta de la copia, por ejemplo `copias/backups/20260101-120000`): `docker compose run --rm --no-deps -v "${PWD}/<copia>:/copia:ro" app bun apps/server/src/cli/restore.ts /copia --force`.
3. El comando comprueba la base de datos (`integrity_check`) y que el número de filas coincida con el de la copia. Debe decir «Copia restaurada y comprobada».
4. Arranca de nuevo (`bun run start` o `docker compose up -d`) y entra para comprobar que están tus salas.

Si ya hay datos en el destino, el comando **se niega a sobrescribirlos** y lo explica. Para reemplazarlos añade `--force`: los datos anteriores no se borran, se renombran con `.antes-de-restaurar-` y la fecha, por si te arrepientes. En una instalación nueva y vacía no hace falta `--force` (en Docker el comando de arriba ya lo lleva; en un volumen nuevo es inofensivo).

Para restaurar en otro ordenador: instala Role Manager (sección 1), copia tu `.env` guardado, y restaura la copia.

## 5. Actualizar

1. Haz una copia (sección 4).
2. Descarga lo nuevo: `git pull`.
3. Docker: `docker compose up -d --build`. Bun: para el servidor, `bun install --frozen-lockfile`, `bun run build` y `bun run start`.
4. Los cambios en la base de datos se aplican solos al arrancar. Tus datos se conservan.
5. Si algo falla, restaura la copia del paso 1 (sección 4) con la versión anterior (`git checkout <versión-anterior>`).

## Qué no se ha probado todavía

- Esta guía no se ha seguido aún de principio a fin en un ordenador limpio.
- El flujo de Docker (copia y restauración) no se ha ejecutado: no había Docker en marcha donde se escribió. La copia y la restauración con Bun sí se probaron contra un servidor en marcha.
- HTTPS con Caddy y un dominio real.
