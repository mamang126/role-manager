# Avisos y licencias

Este proyecto reúne dos tipos de obra con licencias distintas. No se mezclan.

## Código: MIT

El código de Role Manager (todo lo que hay en `apps/` y `packages/`, salvo el contenido del manual) se distribuye bajo la licencia MIT. El texto completo está en [LICENSE](LICENSE).

## Contenido del manual: CC-BY-4.0

El contenido de `packages/system-dnd5e/content/` procede del documento de referencia del sistema 5.2.1 (SRD 5.2.1) de Wizards of the Coast LLC, en su versión en español, y se usa bajo la licencia internacional de atribución/reconocimiento 4.0 de Creative Commons (CC-BY-4.0): <https://creativecommons.org/licenses/by/4.0/legalcode>.

Atribución, copiada literalmente del aviso legal del documento (también en `packages/system-dnd5e/source/attribution.es.txt`):

> Esta obra incluye material procedente del documento de referencia del sistema 5.2.1 (“SRD 5.2.1”) de Wizards of the Coast LLC, disponible en https://www.dndbeyond.com/srd. La licencia sobre el SRD 5.2.1 se concede de acuerdo con la licencia internacional de atribución/reconocimiento 4.0 de Creative Commons, disponible en https://creativecommons.org/licenses/by/4.0/legalcode.

El aviso legal completo está en `packages/system-dnd5e/source/legal-notice.es.txt` y se muestra en la página «Licencias» de la aplicación, que se abre sin iniciar sesión.

### Qué se ha cambiado

El contenido se ha adaptado a partir del PDF: se ha extraído el texto con un script (`packages/system-dnd5e/scripts/`), dividido en entradas con identificador, enlazado entre sí, y las tablas se guardan como filas de texto. Se han unido palabras partidas por la maquetación y corregido los fallos de extracción listados, uno por uno y con su motivo, en `packages/system-dnd5e/source/corrections.json`. El texto de las reglas no se ha reescrito.

Los textos de la interfaz, la guía «Tu primera partida» y el resto de la documentación son obra del proyecto y están bajo MIT.

## Dependencias de terceros

Software libre que usa el proyecto, con la licencia que declara cada paquete en la versión instalada (`bun.lock` fija las versiones). Solo se listan las dependencias directas; las indirectas se pueden consultar en `bun.lock`.

| Paquete                    | Versión | Licencia   | Uso        |
| -------------------------- | ------- | ---------- | ---------- |
| `@dimforge/rapier3d-compat` | 0.21.0  | Apache-2.0 | ejecución  |
| `@hono/bun`                | 1.0.3   | MIT        | ejecución  |
| `@playwright/test`         | 1.66.1  | Apache-2.0 | desarrollo |
| `@react-three/fiber`      | 9.8.2   | MIT        | ejecución  |
| `@radix-ui/react-slot`     | 1.5.6   | MIT        | ejecución  |
| `@tailwindcss/vite`        | 4.3.5   | MIT        | ejecución  |
| `@tanstack/react-query`    | 5.109.0 | MIT        | ejecución  |
| `@tanstack/react-router`   | 1.172.1 | MIT        | ejecución  |
| `@types/bun`               | 1.5.0   | MIT        | desarrollo |
| `@types/three`            | 0.188.0 | MIT        | desarrollo |
| `three`                   | 0.188.0 | MIT        | ejecución  |
| `@types/react`             | 19.3.4  | MIT        | desarrollo |
| `@types/react-dom`         | 19.3.0  | MIT        | desarrollo |
| `@vitejs/plugin-react`     | 6.4.0   | MIT        | ejecución  |
| `better-auth`              | 1.7.32  | MIT        | ejecución  |
| `class-variance-authority` | 0.7.1   | Apache-2.0 | ejecución  |
| `clsx`                     | 2.1.1   | MIT        | ejecución  |
| `drizzle-kit`              | 0.31.11 | MIT        | desarrollo |
| `drizzle-orm`              | 0.45.4  | Apache-2.0 | ejecución  |
| `hono`                     | 5.0.6   | MIT        | ejecución  |
| `i18next`                  | 27.2.17 | MIT        | ejecución  |
| `konva`                    | 10.14.0 | MIT        | ejecución  |
| `lucide-react`             | 1.98.0  | ISC        | ejecución  |
| `react`                    | 19.3.1  | MIT        | ejecución  |
| `react-dom`                | 19.3.1  | MIT        | ejecución  |
| `react-i18next`            | 18.0.5  | MIT        | ejecución  |
| `react-konva`              | 19.3.2  | MIT        | ejecución  |
| `tailwind-merge`           | 3.7.3   | MIT        | ejecución  |
| `tailwindcss`              | 4.3.5   | MIT        | ejecución  |
| `turbo`                    | 2.11.18 | MIT        | desarrollo |
| `uqr`                      | 0.1.3   | MIT        | ejecución  |
| `vite`                     | 8.4.6   | MIT        | ejecución  |
| `zod`                      | 4.6.7   | MIT        | ejecución  |

También se usa Bun (MIT) como entorno de ejecución y gestor de paquetes.

La imagen Docker incluye además, como dependencia indirecta, [`lightningcss`](https://github.com/parcel-bundler/lightningcss) 1.33.0 bajo la licencia [MPL-2.0](https://www.mozilla.org/MPL/2.0/). Se usa sin modificar y su código fuente está en ese repositorio.

## GIPHY

`apps/web/src/features/gifs/powered-by-giphy.png` es la marca de atribución oficial de GIPHY, propiedad de GIPHY. No está bajo la licencia MIT: solo se usa para atribuir los GIF que se muestran con su API.
