import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

/** Where the official PDF comes from, and the hash the importer insists on (see source/SOURCE.md). */
export const SOURCE_URL =
  "https://media.dndbeyond.com/compendium-images/srd/5.2/SP_SRD_CC_v5.2.1.pdf";
export const SOURCE_SHA256 =
  "9ecc1b980016b104004424a4323a65cdd6b396fce4f12b49bc524ebbab8088b5";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const cacheDir = `${repoRoot}.cache`;
const pdfPath = `${cacheDir}/srd-es-5.2.1.pdf`;
const textPath = `${cacheDir}/srd-es-5.2.1.txt`;

function sha256(bytes: Uint8Array): string {
  return new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
}

/** Downloads the PDF once into `.cache/` and refuses it if its hash is not the pinned one. */
async function ensurePdf(): Promise<void> {
  mkdirSync(cacheDir, { recursive: true });
  if (existsSync(pdfPath)) {
    const hash = sha256(new Uint8Array(await readFile(pdfPath)));
    if (hash === SOURCE_SHA256) return;
    console.warn(`Cached PDF has hash ${hash}; downloading it again.`);
  }
  const res = await fetch(SOURCE_URL);
  if (!res.ok)
    throw new Error(`Could not download the SRD: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const hash = sha256(bytes);
  if (hash !== SOURCE_SHA256) {
    throw new Error(
      `The downloaded SRD has hash ${hash}, expected ${SOURCE_SHA256}. ` +
        "Review the new version and update source/SOURCE.md before importing.",
    );
  }
  writeFileSync(pdfPath, bytes);
}

/** The text of the PDF, one string per page (`pages[0]` is page 1, which equals the printed number). */
export async function loadPages(): Promise<string[]> {
  await ensurePdf();
  if (!existsSync(textPath)) {
    const run = Bun.spawnSync([
      "pdftotext",
      "-enc",
      "UTF-8",
      pdfPath,
      textPath,
    ]);
    if (run.exitCode !== 0) {
      throw new Error(
        "pdftotext from Xpdf 4.x (the one in Git for Windows; its -table option is used) is required to import the manual: " +
          run.stderr.toString(),
      );
    }
  }
  const text = await readFile(textPath, "utf8");
  const pages = text.split("\f");
  // The text ends with a form feed: drop the empty last "page".
  if (pages.at(-1)?.trim() === "") pages.pop();
  return pages;
}

/**
 * The text of some pages as it is written in the file (`pdftotext -raw`), one string per
 * page: on pages of two columns it follows each column from top to bottom.
 */
export async function loadRawPages(
  first: number,
  last: number,
): Promise<string[]> {
  await ensurePdf();
  const out = `${cacheDir}/srd-es-5.2.1-raw-${first}-${last}.txt`;
  if (!existsSync(out)) {
    const run = Bun.spawnSync([
      "pdftotext",
      "-raw",
      "-f",
      String(first),
      "-l",
      String(last),
      "-enc",
      "UTF-8",
      pdfPath,
      out,
    ]);
    if (run.exitCode !== 0) {
      throw new Error(`pdftotext -raw failed: ${run.stderr.toString()}`);
    }
  }
  const parts = (await readFile(out, "utf8")).split("\f");
  return Array.from({ length: last - first + 1 }, (_, i) => parts[i] ?? "");
}

/**
 * The text of some pages in table mode (`pdftotext -table`), one string per page. The default
 * mode puts every column of a table in its own block and the rows lose their alignment; the
 * table mode keeps each row on one line. Returns `{ [page]: text }`.
 */
export async function loadTablePages(
  first: number,
  last: number,
): Promise<Record<number, string>> {
  await ensurePdf();
  const out = `${cacheDir}/srd-es-5.2.1-table-${first}-${last}.txt`;
  if (!existsSync(out)) {
    const run = Bun.spawnSync([
      "pdftotext",
      "-table",
      "-f",
      String(first),
      "-l",
      String(last),
      "-enc",
      "UTF-8",
      pdfPath,
      out,
    ]);
    if (run.exitCode !== 0) {
      throw new Error(
        `pdftotext -table failed (it needs the Xpdf version, 4.x): ${run.stderr.toString()}`,
      );
    }
  }
  const parts = (await readFile(out, "utf8")).split("\f");
  const pages: Record<number, string> = {};
  for (let p = first; p <= last; p++) pages[p] = parts[p - first] ?? "";
  return pages;
}
