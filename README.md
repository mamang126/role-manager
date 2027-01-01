# 🎲 Tapete

**Tu mesa de rol, en la tele.** Una web para jugar a D&D 5e en persona aunque nadie se haya leído el manual: cada jugador lleva su ficha en el móvil y el mapa se ve en una tele o una tablet.

Gratis, de código abierto (MIT), en tu propio servidor y sin necesidad de Internet. La interfaz y el manual están en español.

![La tele muestra una mazmorra con las fichas del grupo y una tirada; a los lados, un móvil con la ficha de una maga y otro con un dado de veinte caras](docs/media/portada.png)

[![Vídeo de presentación de Tapete: personajes, dados, mapas y la mesa en la tele](docs/media/tapete.gif)](docs/media/tapete.mp4?raw=true)

▶ [Descargar el vídeo completo con sonido (53 s, 8 MB)](docs/media/tapete.mp4?raw=true)

## Tu primera partida

1. **El máster crea una sala** y empareja la tele con un código.
2. **Cada jugador escanea un QR** y entra desde su móvil.
3. **Un asistente guía la creación del personaje**, con recomendaciones en cada paso.
4. **A jugar:** el mapa en la tele, las tiradas en la mano.

## Qué incluye

### 🧙 Personajes guiados

Las clases se presentan de la más fácil a la más difícil, cada término se puede consultar al tocarlo y cada número de la ficha explica de dónde sale. Con prisa, un botón rellena lo que falta con lo recomendado.

<img src="docs/media/personaje.gif" width="300" alt="Creación de un personaje: clase, trasfondo, nombre y ficha terminada">

### 🎲 Dados

Se tira tocando el número de la ficha, con dados en 3D. El resultado sale del servidor, la tele anuncia las tiradas públicas y el máster puede tirar en secreto.

<img src="docs/media/dados.gif" width="300" alt="Un dado de veinte caras rueda en el móvil y muestra el total desglosado">

### 🗺️ Mapas en un clic

Genera reinos, pueblos, ciudades y mazmorras. Desde un lugar del reino se crea su propio mapa y se entra en él. También puedes subir los tuyos.

<img src="docs/media/generadores.gif" width="720" alt="Mapas generados: dos reinos, dos ciudades y dos mazmorras">

### 🌫️ Niebla de guerra

El máster destapa la mazmorra sala a sala. La tele solo recibe lo que ya se ha descubierto: ni las trampas ni las notas salen del servidor.

<img src="docs/media/niebla.gif" width="900" alt="A la izquierda, la mazmorra completa que ve el máster; a la derecha, la mesa la descubre sala a sala">

### 📖 El manual, dentro

El SRD 5.2.1 en español, con buscador y la guía «Tu primera partida».

## Instalar

Necesitas Git y Docker con Compose v2.

```sh
git clone https://github.com/mamang126/role-manager.git
cd role-manager
cp apps/server/.env.example .env
```

Abre `.env` y cambia dos líneas:

- `BETTER_AUTH_SECRET`: una clave larga y al azar, de 32 caracteres como mínimo.
- `PUBLIC_URL`: la dirección del ordenador en tu red, por ejemplo `http://192.168.1.40:3000`, para que entren los móviles y la tele.

```sh
docker compose up -d --build
```

Abre esa dirección en el navegador. **La primera cuenta que se registra es la del administrador.**

La [guía de instalación](docs/instalacion.md) está pensada para quien no programa: sin Docker, HTTPS, actualizaciones y copias de seguridad.

## Estado

Proyecto joven (versión 0.1.0). Hoy los personajes son de **nivel 1**. Lo siguiente es la ayuda de turno y el combate; después, campañas y subida de nivel. Consulta el [roadmap](docs/roadmap.md) y el [historial de cambios](CHANGELOG.md).

## Contribuir

Los errores y las ideas, en las [issues](https://github.com/mamang126/role-manager/issues). Para colaborar con código, lee [CONTRIBUTING.md](CONTRIBUTING.md); el diseño está en [docs/](docs/).

## Licencia

El código es [MIT](LICENSE). El contenido del manual procede del SRD 5.2.1 y se distribuye bajo CC-BY-4.0: la atribución está en [NOTICE.md](NOTICE.md).
