import { z } from "zod";

/*
 * GIPHY, asked straight from the browser as its terms require (D-80): no proxy, the
 * addresses used as they come, and nothing of what it answers is kept beyond the page.
 */

const API = "https://api.giphy.com/v1/gifs";
export const GIF_PAGE = 24;
export const GIF_QUERY_MAX = 50;
/** Keeps what comes out fit for a table with anyone at it. */
const RATING = "pg";

const measure = z.coerce.number().positive();
const gifSchema = z.object({
  id: z.string(),
  title: z.string().optional(),
  images: z.object({
    fixed_width: z.object({ url: z.url() }),
    original: z.object({ mp4: z.url(), width: measure, height: measure }),
  }),
});
const answerSchema = z.object({ data: z.array(z.unknown()) });

export interface Gif {
  id: string;
  title: string;
  /** Small animated picture for the list of results. */
  preview: string;
  /** Video that plays on the board. */
  video: string;
  width: number;
  height: number;
}

export type GiphyError = "limit" | "key" | "network";

export class GiphyFailure extends Error {
  constructor(readonly reason: GiphyError) {
    super(reason);
  }
}

/** The GIFs of an answer; one without the parts we show is left out. */
export function readGifs(body: unknown): Gif[] {
  const answer = answerSchema.safeParse(body);
  if (!answer.success) return [];
  return answer.data.data.flatMap((item) => {
    const gif = gifSchema.safeParse(item);
    if (!gif.success) return [];
    const { id, title, images } = gif.data;
    return [
      {
        id,
        title: title ?? "",
        preview: images.fixed_width.url,
        video: images.original.mp4,
        width: images.original.width,
        height: images.original.height,
      },
    ];
  });
}

async function ask(path: string, params: Record<string, string>) {
  let response: Response;
  try {
    response = await fetch(`${API}${path}?${new URLSearchParams(params)}`);
  } catch {
    throw new GiphyFailure("network");
  }
  if (response.status === 429) throw new GiphyFailure("limit");
  if (response.status === 401 || response.status === 403) {
    throw new GiphyFailure("key");
  }
  if (!response.ok) throw new GiphyFailure("network");
  return readGifs(await response.json().catch(() => null));
}

/** Search, or what is popular now when nothing is typed. */
export function findGifs(apiKey: string, query: string): Promise<Gif[]> {
  const q = query.trim().slice(0, GIF_QUERY_MAX);
  const params = { api_key: apiKey, limit: String(GIF_PAGE), rating: RATING };
  return q
    ? ask("/search", { ...params, q, lang: "es" })
    : ask("/trending", params);
}

export function gifsById(apiKey: string, ids: string[]): Promise<Gif[]> {
  return ask("", { api_key: apiKey, ids: ids.join(",") });
}
