/** Built from code points so no invisible character hides in the source. */
const SOFT_HYPHEN = String.fromCodePoint(0x00ad);
const NB_HYPHEN = String.fromCodePoint(0x2011);
const ZERO_WIDTH_SPACE = String.fromCodePoint(0x200b);
const FOOTER =
  /^(\d+\s+)?Documento de referencia del sistema 5\.2\.1(\s+\d+)?$/;

/**
 * Repairs what the PDF layout leaves in its text:
 * - running footers («195 Documento de referencia del sistema 5.2.1») and the page number
 *   that sometimes sits alone before them;
 * - soft hyphens (U+00AD), sometimes followed by a space, that the layout leaves inside words;
 * - zero-width spaces (U+200B), invisible and useless in the text;
 * - words split at a line end with a non-breaking hyphen (U+2011) and a space («des‑ ventaja»).
 *   Other non-breaking hyphens («CC‑BY‑4.0») become a normal hyphen.
 */
export function cleanPage(page: string): string {
  const lines = page.split("\n").map((line) => line.trimEnd());
  const kept: string[] = [];
  for (const line of lines) {
    if (FOOTER.test(line.trim())) {
      // A lone number just before the footer is the page number.
      while (kept.length > 0 && kept.at(-1) === "") kept.pop();
      if (kept.length > 0 && /^\d+$/.test(kept.at(-1) ?? "")) kept.pop();
      continue;
    }
    kept.push(line);
  }
  return (
    kept
      .join("\n")
      .replace(new RegExp(`${SOFT_HYPHEN}[ \n]?`, "g"), "")
      .replace(new RegExp(`${NB_HYPHEN}[ \\n]+(?=\\p{Ll})`, "gu"), "")
      // A plain hyphen at a line end followed by a lowercase letter is a split word too.
      .replace(/(\p{L})-\n(?=\p{Ll})/gu, "$1")
      .replaceAll(NB_HYPHEN, "-")
      .replaceAll(ZERO_WIDTH_SPACE, "")
  );
}
