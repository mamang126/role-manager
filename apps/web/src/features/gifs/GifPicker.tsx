import { Button } from "@role-manager/ui";
import { useState, type FormEvent } from "react";
import { inputClass } from "../../components/Field";
import { useGifText } from "../../i18n/gifs";
import {
  GIF_QUERY_MAX,
  GiphyFailure,
  findGifs,
  type Gif,
  type GiphyError,
} from "./giphy";
import { rememberGif } from "./media";
import poweredBy from "./powered-by-giphy.png";

/** The mark GIPHY asks to show wherever its GIFs are; white, so it goes on black. */
export function PoweredByGiphy() {
  return (
    <img
      src={poweredBy}
      alt="Powered By GIPHY"
      width={158}
      className="h-auto self-start rounded bg-black p-1"
    />
  );
}

/** Search GIPHY and pick one. A request is made only when asked: there are few an hour. */
export function GifPicker({
  apiKey,
  onPick,
}: {
  apiKey: string;
  onPick(gif: Gif): void;
}) {
  const g = useGifText();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Gif[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<GiphyError>();

  async function search(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      setResults(await findGifs(apiKey, query));
    } catch (failure) {
      setError(failure instanceof GiphyFailure ? failure.reason : "network");
    }
    setBusy(false);
  }

  return (
    <section
      aria-labelledby="gif-picker-title"
      className="flex flex-col gap-3 rounded-md border border-border p-3"
    >
      <h2 id="gif-picker-title" className="text-lg font-semibold">
        <span aria-hidden="true">🎞️ </span>
        {g("title")}
      </h2>
      <p className="text-sm text-muted-foreground">{g("help")}</p>
      <form onSubmit={search} className="flex gap-2">
        <input
          type="search"
          className={`${inputClass} min-w-0 flex-1`}
          aria-label={g("search")}
          placeholder={g("search")}
          maxLength={GIF_QUERY_MAX}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button type="submit" disabled={busy}>
          {query.trim() ? g("find") : g("trending")}
        </Button>
      </form>
      <div aria-live="polite" className="text-sm">
        {busy && <p>{g("searching")}</p>}
        {error && (
          <p role="alert" className="font-medium">
            {g(`errors.${error}`)}
          </p>
        )}
        {!busy && !error && results?.length === 0 && <p>{g("none")}</p>}
      </div>
      {results && results.length > 0 && (
        <ul className="grid max-h-72 grid-cols-3 gap-1 overflow-y-auto">
          {results.map((gif) => (
            <li key={gif.id}>
              <button
                type="button"
                aria-label={g("add", { title: gif.title || g("untitled") })}
                onClick={() => {
                  rememberGif(gif);
                  onPick(gif);
                }}
                className="w-full rounded-md border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <img
                  src={gif.preview}
                  alt=""
                  loading="lazy"
                  className="h-20 w-full rounded-md object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
      <PoweredByGiphy />
    </section>
  );
}
