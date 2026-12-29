# Importador del contenido

Genera `content/es/*.json` a partir del PDF oficial (ver `../source/SOURCE.md` y D-51).

```sh
bun run import      # desde packages/system-dnd5e; necesita pdftotext (poppler)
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
