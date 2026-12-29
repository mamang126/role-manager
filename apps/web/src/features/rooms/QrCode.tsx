import { useMemo } from "react";
import { renderSVG } from "uqr";

/** QR drawn in the browser (no external service). Shown as an image, never as injected HTML. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const src = useMemo(
    () =>
      `data:image/svg+xml;utf8,${encodeURIComponent(renderSVG(text, { ecc: "M", border: 2 }))}`,
    [text],
  );
  return (
    <img
      src={src}
      alt={label}
      width={224}
      height={224}
      className="rounded-md border border-border bg-white"
    />
  );
}
