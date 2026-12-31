import { join } from "node:path";
import { createBackup } from "../backup";
import { dataDirFor } from "../config";

// Usage: bun run backup [destination-folder]. Reads DATABASE_PATH (from .env or the environment).
const databasePath = process.env.DATABASE_PATH;
if (!databasePath) {
  console.error("Falta DATABASE_PATH. Revisa tu fichero .env.");
  process.exit(1);
}
const stamp = new Date()
  .toISOString()
  .replaceAll(/[-:]/g, "")
  .replace("T", "-")
  .slice(0, 15);
const outDir =
  process.argv[2] ?? join(dataDirFor(databasePath), "backups", stamp);

try {
  const result = createBackup({ databasePath, outDir });
  const rows = Object.values(result.tables).reduce((a, b) => a + b, 0);
  console.log(`Copia hecha en: ${result.dir}`);
  console.log(
    `${Object.keys(result.tables).length} tablas, ${rows} filas, ${result.assetFiles} ficheros de imágenes.`,
  );
  if (result.missingAssets.length > 0) {
    console.warn(
      `Aviso: ${result.missingAssets.length} imágenes de la base de datos no estaban en disco.`,
    );
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
