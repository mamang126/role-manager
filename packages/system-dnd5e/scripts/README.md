# Importador del contenido

Genera `content/es/*.json` a partir del PDF oficial (ver `../source/SOURCE.md` y D-51).

```sh
bun run import      # desde packages/system-dnd5e; necesita pdftotext de Xpdf 4.x (opción -table; no probado con poppler)
```

El PDF se descarga a `.cache/` y se comprueba su hash. Dos ejecuciones dan los mismos ficheros.

## Patrón para añadir un tipo (el de `conditions.ts`)

1. **Localiza** las entradas con `parseGlossary` (glosario) o un lector de capítulo parecido. Cada entrada lleva su página.
2. **Valida contra una lista de la propia fuente** (en las condiciones, la entrada «Estado»): lo que falta o sobra va a `problems` y la ejecución falla. Nada se omite en silencio.
3. **IDs en inglés** en un mapa explícito (`CONDITION_IDS`); un nombre sin ID es un problema.
4. **Referencias** por patrones de texto, siempre `tipo/id`.
5. **Correcciones manuales** solo en `source/corrections.json`, con `entry`, `field`, `find`, `replace` y `reason`. Si el texto a corregir ya no está, la importación falla.
6. **Prueba** del tipo: se valida el JSON versionado (`src/content.test.ts`) y se compara a mano con el PDF, entrada por entrada, anotando el resultado en `docs/fase-2.md`.

Lo que repara `clean.ts`: pies de página, guiones blandos y palabras partidas por la maquetación.

## Glosario y reglas

- `terms.ts` importa el glosario (páginas 194 a 210) con `parseGlossary`. Los IDs son el nombre sin tildes (D-54).
- `rules.ts` importa los apartados que el índice lista en «Cómo jugar», «Creación de personajes» y «Conjuros». Lee el texto con `columns.ts`, que corta cada página en columnas y reconoce las tablas (modo `pdftotext -table`).
- `links.ts` convierte los nombres entre comillas en `refs`.
- `bun scripts/check-rules.ts` compara las palabras de las reglas con las del modo normal del mismo PDF. Cualquier palabra perdida, repetida o partida aparece como diferencia; las que quedan hoy están explicadas en `docs/fase-2.md` (F2-9).

## Datos de creación de personajes (F3-1b)

`creation.ts` genera `content/es/creation.json`: las filas de nivel 1 de las tablas de clase (modo tabla), las tablas de «Creación de personajes», los linajes y el equipo inicial como datos. También importa como reglas las propiedades y maestrías de armas y las invocaciones de nivel 1.

## Bestiario (F5-2)

`monsters.ts` importa «Monstruos de la A a la Z» y «Animales» (páginas 283 a 398) con `pdftotext -raw`, que recorre cada columna de arriba abajo. La importación falla si falta alguna criatura del «Índice de perfiles» o si sus números no cuadran entre sí (medias de dados, modificadores, puntuación de iniciativa).

## Auditoría (F2-10)

- `bun scripts/audit.ts [tipo]`: comprueba que cada trozo de texto del contenido está en el PDF (modo normal). Sale con 1 si falta alguno que no esté en `KNOWN`.
- `bun scripts/audit-numbers.ts`: comprueba costes, pesos, dados de daño, dados de golpe y número de habilidades contra el texto en modo tabla.
- `bun scripts/audit-monsters.ts`: comprueba CA, iniciativa, PG, VD y características de cada perfil contra el modo tabla.

Necesitan el PDF en caché, como el importador.
