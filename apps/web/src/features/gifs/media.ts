import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { gifsById, type Gif } from "./giphy";

/** The key of this instance, or `null` when it has none: then there are no GIFs. */
export function useGiphyKey(
  audience: "gm" | "display",
  roomId: string | undefined,
): string | null {
  const path =
    audience === "display" ? "/api/displays/gifs" : `/api/rooms/${roomId}/gifs`;
  const { data } = useQuery({
    queryKey: ["giphy-key", path],
    enabled: audience === "display" || roomId !== undefined,
    staleTime: Infinity,
    queryFn: async () => {
      const result = await api<{ apiKey: string | null }>("GET", path);
      return result.ok ? (result.data?.apiKey ?? null) : null;
    },
  });
  return data ?? null;
}

/** What GIPHY said about each GIF, while the page is open and no longer (its terms). */
const known = new Map<string, Gif>();

/** A search result is already known: placing it costs no second request. */
export function rememberGif(gif: Gif) {
  known.set(gif.id, gif);
}

/** The videos of these GIFs, asked for together. */
export function useGifs(
  ids: readonly string[],
  apiKey: string | null,
): ReadonlyMap<string, Gif> {
  const [, setLoaded] = useState(0);
  const missing = [...new Set(ids.filter((id) => !known.has(id)))].sort();
  const wanted = missing.join(",");
  useEffect(() => {
    if (!apiKey || !wanted) return;
    let alive = true;
    gifsById(apiKey, wanted.split(",").slice(0, 100)).then(
      (gifs) => {
        gifs.forEach(rememberGif);
        if (alive) setLoaded((n) => n + 1);
      },
      // The board keeps its placeholder: it is asked again the next time it is opened.
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [apiKey, wanted]);
  return known;
}

/** A muted video playing in a loop, once it has a frame to show. */
export function useGifVideo(src: string | undefined): HTMLVideoElement | null {
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  useEffect(() => {
    setVideo(null);
    if (!src) return;
    const element = document.createElement("video");
    element.muted = true;
    element.loop = true;
    element.playsInline = true;
    const ready = () => {
      setVideo(element);
      element.play().catch(() => {});
    };
    element.addEventListener("loadeddata", ready, { once: true });
    element.src = src;
    return () => {
      element.removeEventListener("loadeddata", ready);
      element.pause();
      element.removeAttribute("src");
      element.load();
    };
  }, [src]);
  return video;
}
