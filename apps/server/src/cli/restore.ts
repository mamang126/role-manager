import { parseArgs } from "node:util";
import { restoreBackup } from "../backup";

// Usage: bun run restore <backup-folder> [--force]. The server must be stopped.
const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  options: { force: { type: "boolean", default: false } },
  allowPositionals: true,
});
const databasePath = process.env.DATABASE_PATH;
if (!databasePath) {
  console.error("Falta DATABASE_PATH. Revisa tu fichero .env.");
  process.exit(1);
}
const from = positionals[0];
if (!from || positionals.length > 1) {
  console.error("Uso: bun run restore <carpeta-de-la-copia> [--force]");
  process.exit(1);
}

try {
  const result = restoreBackup({ from, databasePath, force: values.force });
  const rows = Object.values(result.tables).reduce((a, b) => a + b, 0);
  console.log("Copia restaurada y comprobada (integrity_check: ok).");
  console.log(
    `${Object.keys(result.tables).length} tablas, ${rows} filas, ${result.assetFiles} ficheros de imágenes.`,
  );
  for (const path of result.movedAside) {
    console.log(`Los datos anteriores se han guardado en: ${path}`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
