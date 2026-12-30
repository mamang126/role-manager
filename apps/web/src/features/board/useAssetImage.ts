import { useEffect, useState } from "react";

/** One download per asset, kept for the page's life. A failed asset resolves to `null`. */
const images = new Map<string, Promise<HTMLImageElement | null>>();

export function assetUrl(assetId: string): string {
  return `/api/assets/${encodeURIComponent(assetId)}`;
}

function load(assetId: string): Promise<HTMLImageElement | null> {
  let found = images.get(assetId);
  if (!found) {
    found = new Promise((resolve) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => {
        // Let a later render try again (the map may have been shown since).
        images.delete(assetId);
        resolve(null);
      };
      image.src = assetUrl(assetId);
    });
    images.set(assetId, found);
  }
  return found;
}

/** The image of an asset (map or token), or `undefined` while it loads or if it cannot. */
export function useAssetImage(
  assetId: string | null | undefined,
): HTMLImageElement | undefined {
  const [loaded, setLoaded] = useState<{
    id: string;
    image: HTMLImageElement;
  }>();
  useEffect(() => {
    if (!assetId) return;
    let cancelled = false;
    void load(assetId).then((image) => {
      if (!cancelled && image) setLoaded({ id: assetId, image });
    });
    return () => {
      cancelled = true;
    };
  }, [assetId]);
  return assetId && loaded?.id === assetId ? loaded.image : undefined;
}
