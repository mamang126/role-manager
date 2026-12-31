# Requisitos

## Visión

Que un grupo con jugadores novatos pueda sentarse a una mesa y empezar a jugar sin haberse leído un manual. La app guía la creación del personaje, explica las reglas donde hacen falta y muestra el tablero en una pantalla común.

## Alcance

- **Juego presencial primero.** El tablero está en una TV o tablet; cada jugador lleva su ficha en el móvil.
- **Self-hosted y open source** (licencia MIT). Cada grupo monta su instancia.
- **Primer sistema:** D&D 5e con las reglas del SRD 5.2.1. Otros sistemas llegan después sobre el mismo motor.
- **Interfaz y manual en español**, con los textos externalizados para añadir idiomas.

## Roles

| Rol           | Ámbito    | Puede                                                         |
| ------------- | --------- | ------------------------------------------------------------- |
| Administrador | Instancia | Gestionar usuarios y elegir registro abierto o por invitación |
| Usuario       | Instancia | Crear salas, unirse a salas y crear personajes                |
| Máster        | Sala      | Invitar, controlar el tablero y ver todas las fichas          |
| Jugador       | Sala      | Gestionar sus personajes y ver lo que el máster muestra       |
| Pantalla      | Sala      | Solo ver el tablero; es un dispositivo, no un usuario         |

Máster y Jugador son roles **por sala**: una persona puede ser máster en una y jugador en otra. Quien crea la sala es su máster.

## Requisitos funcionales

La columna Fase remite al [roadmap](roadmap.md).

### Usuarios

| ID   | Requisito                                                                         | Fase |
| ---- | --------------------------------------------------------------------------------- | ---- |
| US-1 | Registrarse, iniciar y cerrar sesión con email y contraseña                       | 1    |
| US-2 | El primer usuario de la instancia es administrador                                | 1    |
| US-3 | Registro abierto o solo por invitación, configurable                              | 1    |
| US-4 | Recuperar la contraseña sin servidor de correo: el administrador genera un enlace | 1    |
| US-5 | Envío de correos por SMTP, opcional                                               | 6    |

### Salas

| ID   | Requisito                                                     | Fase |
| ---- | ------------------------------------------------------------- | ---- |
| SA-1 | Crear, editar y archivar una sala, eligiendo sistema de juego | 1    |
| SA-2 | Invitar por enlace o QR con caducidad, revocable              | 1    |
| SA-3 | El máster puede expulsar jugadores y ceder su rol             | 1    |
| SA-4 | Ver quién está conectado                                      | 4    |

### Manual

| ID   | Requisito                                                             | Fase |
| ---- | --------------------------------------------------------------------- | ---- |
| MA-1 | Consultar las reglas por categorías, desde el móvil                   | 2    |
| MA-2 | Buscar conjuros, reglas y equipo, tolerando tildes                    | 2    |
| MA-3 | Ver la explicación de un término al tocarlo, sin salir de la pantalla | 2    |
| MA-4 | Guía «Tu primera partida» con lo mínimo para empezar                  | 2    |
| MA-5 | Mostrar la atribución que exige la licencia del SRD                   | 2    |

### Personajes

| ID    | Requisito                                                                                     | Fase |
| ----- | --------------------------------------------------------------------------------------------- | ---- |
| PE-1  | Asistente paso a paso para crear un personaje de nivel 1                                      | 3    |
| PE-2  | Cada paso explica la decisión y propone una opción para novatos                               | 3    |
| PE-3  | Guardar el borrador y continuar más tarde                                                     | 3    |
| PE-4  | Calcular los valores derivados y mostrar de dónde sale cada número                            | 3    |
| PE-5  | Personajes pregenerados para empezar al momento                                               | 3    |
| PE-6  | Durante la partida: puntos de golpe, espacios de conjuro, inventario y condiciones            | 3    |
| PE-7  | Un personaje pertenece a su usuario y se asigna a una sala                                    | 3    |
| PE-10 | Los demás jugadores solo ven nombre, clase, retrato y estado aproximado (sano, herido, caído) | 3    |
| PE-8  | Subida de nivel asistida                                                                      | 6    |
| PE-9  | Exportar la ficha a PDF y JSON                                                                | 6    |

### Tablero

| ID    | Requisito                                                          | Fase |
| ----- | ------------------------------------------------------------------ | ---- |
| TA-1  | Subir una imagen de mapa y ajustarle una cuadrícula                | 4    |
| TA-2  | El máster coloca, mueve y elimina fichas con ratón o táctil        | 4    |
| TA-3  | Dibujar a mano alzada, formas y borrar                             | 4    |
| TA-4  | Emparejar una pantalla con código o QR, sin iniciar sesión en ella | 4    |
| TA-5  | Los cambios aparecen en la pantalla al instante                    | 4    |
| TA-6  | Lo que el máster oculta nunca se envía a jugadores ni pantalla     | 4    |
| TA-7  | El tablero se recupera tras una recarga o un corte de red          | 4    |
| TA-8  | Preparar varias escenas y cambiar entre ellas                      | 4    |
| TA-9  | Niebla de guerra                                                   | 5    |
| TA-10 | Medir distancias y plantillas de área                              | 5    |
| TA-11 | Generar un mapa (reino y pueblo o ciudad; después mazmorra)        | 5    |

### Pantalla

Además del tablero, el máster elige qué se ve en la TV o tablet.

| ID   | Requisito                                                                                  | Fase |
| ---- | ------------------------------------------------------------------------------------------ | ---- |
| PA-1 | Usar la vista de pantalla en una tablet Android o enviarla a una TV desde Android o Chrome | 4    |
| PA-2 | Mostrar imágenes y GIF a pantalla completa y volver al tablero                             | 5    |
| PA-3 | Mostrar pistas de texto con estilo de carta o cartel                                       | 5    |
| PA-4 | Reproducir vídeos de YouTube; requiere Internet                                            | 5    |
| PA-5 | Mostrar las tiradas compartidas                                                            | 5    |

### Dados

El diseño está en [arquitectura.md](arquitectura.md#dados).

| ID    | Requisito                                                                         | Fase |
| ----- | --------------------------------------------------------------------------------- | ---- |
| DA-1  | Tirar desde la hoja con un toque, o componer una tirada libre                     | 3    |
| DA-2  | Dados 3D en el móvil que se lanzan deslizando y caen en el resultado del servidor | 3    |
| DA-3  | Explicar el resultado: dado, modificadores y de dónde sale cada uno               | 3    |
| DA-4  | Ventaja y desventaja, mostrando el dado descartado                                | 3    |
| DA-5  | Historial de tiradas de la sala, en directo                                       | 3    |
| DA-6  | Tiradas ocultas del máster, que puede revelar después                             | 3    |
| DA-7  | Color de dados propio de cada jugador                                             | 3    |
| DA-8  | Sonido y vibración desactivables, animación omitible y modo sin movimiento        | 3    |
| DA-9  | Los dados lanzados desde el móvil ruedan en la TV                                 | 5    |
| DA-10 | Lanzar agitando el móvil; requiere HTTPS                                          | 5    |

### Partida en vivo

| ID   | Requisito                                                                                                        | Fase |
| ---- | ---------------------------------------------------------------------------------------------------------------- | ---- |
| PV-2 | «¿Qué puedo hacer en mi turno?»: ataques, conjuros y acciones de la hoja, explicados, marcando a mano lo gastado | 5    |
| PV-3 | Orden de iniciativa visible en la pantalla                                                                       | 5    |
| PV-4 | Bestiario del SRD para añadir enemigos al combate                                                                | 5    |
| PV-5 | Notas del máster y diario compartido                                                                             | 6    |
| PV-6 | Aventura de ejemplo para másteres novatos (deseable)                                                             | 6    |

## Requisitos no funcionales

| ID   | Requisito                                                                                      |
| ---- | ---------------------------------------------------------------------------------------------- |
| NF-1 | SQLite en el MVP; PostgreSQL opcional después (fase 6)                                         |
| NF-2 | Instalación con un único `docker compose up`                                                   |
| NF-3 | Funciona en red local sin Internet una vez instalado, salvo YouTube y otras funciones marcadas |
| NF-4 | Un movimiento de ficha llega a la pantalla en menos de 200 ms en red local                     |
| NF-5 | Fichas y manual pensados primero para móvil; control del tablero, para tablet y escritorio     |
| NF-6 | Accesibilidad WCAG 2.2 AA fuera del lienzo                                                     |
| NF-7 | Los permisos se comprueban siempre en el servidor                                              |
| NF-8 | Copia de seguridad y restauración documentadas                                                 |
| NF-9 | Todo contenido de terceros tiene licencia compatible y atribución                              |

## Fuera de alcance por ahora

- Videollamada entre jugadores.
- Dados físicos: las tiradas son solo digitales.
- Sesión cero.
- Música y ambiente.
- Que los jugadores muevan fichas desde su dispositivo. El modelo de permisos lo deja abierto.
- Mapas 3D, iluminación dinámica y automatización completa del combate.
- Aplicaciones nativas.
- Contenido de manuales comerciales que no esté en el SRD.

## Glosario

| Término           | Significado                                                         |
| ----------------- | ------------------------------------------------------------------- |
| Sala              | Grupo de juego persistente: miembros, personajes y escenas          |
| Escena            | Un tablero concreto: mapa, cuadrícula, fichas y dibujos             |
| Ficha (tablero)   | Pieza que representa a un personaje o enemigo; `token` en el código |
| Hoja de personaje | Datos del personaje; `character` en el código                       |
| Sistema           | Reglas de un juego, por ejemplo D&D 5e                              |
| SRD               | Documento con las reglas de D&D publicadas bajo licencia abierta    |
