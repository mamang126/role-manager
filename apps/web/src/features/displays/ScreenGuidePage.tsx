import { Link } from "@tanstack/react-router";
import { useDisplayText, type DisplayTextKey } from "../../i18n/displays";

const steps = (
  keys: DisplayTextKey[],
  d: ReturnType<typeof useDisplayText>,
) => (
  <ol className="flex list-decimal flex-col gap-2 pl-6">
    {keys.map((key) => (
      <li key={key}>{d(key)}</li>
    ))}
  </ol>
);

/**
 * How to set up a tablet or a TV as the table's screen (F4-12). Open without signing in:
 * it is read on the device that will become the screen, or on the game master's phone.
 */
export function ScreenGuidePage() {
  const d = useDisplayText();
  return (
    <main
      id="main"
      className="mx-auto flex max-w-3xl flex-col gap-5 p-4 sm:p-6"
    >
      <h1 className="text-2xl font-bold">{d("guide.title")}</h1>
      <p>{d("guide.intro")}</p>

      <section
        role="note"
        aria-labelledby="guide-warning"
        data-testid="screen-warning"
        className="flex flex-col gap-2 rounded-md border-2 border-foreground p-4"
      >
        <h2 id="guide-warning" className="text-lg font-bold">
          <span aria-hidden="true">⚠ </span>
          {d("guide.warningLabel")}
        </h2>
        <p className="font-semibold">{d("guide.warning")}</p>
        <p>{d("guide.warningWhy")}</p>
      </section>

      <section aria-labelledby="guide-tablet" className="flex flex-col gap-2">
        <h2 id="guide-tablet" className="text-xl font-semibold">
          {d("guide.tabletTitle")}
        </h2>
        {steps(
          ["guide.tablet1", "guide.tablet2", "guide.tablet3", "guide.tablet4"],
          d,
        )}
      </section>

      <section aria-labelledby="guide-tv" className="flex flex-col gap-3">
        <h2 id="guide-tv" className="text-xl font-semibold">
          {d("guide.tvTitle")}
        </h2>
        <h3 className="text-lg font-semibold">{d("guide.tvComputerTitle")}</h3>
        {steps(
          [
            "guide.tvComputer1",
            "guide.tvComputer2",
            "guide.tvComputer3",
            "guide.tvComputer4",
          ],
          d,
        )}
        <h3 className="text-lg font-semibold">{d("guide.tvAndroidTitle")}</h3>
        {steps(["guide.tvAndroid1", "guide.tvAndroid2", "guide.tvAndroid3"], d)}
      </section>

      <section aria-labelledby="guide-after" className="flex flex-col gap-2">
        <h2 id="guide-after" className="text-xl font-semibold">
          {d("guide.afterTitle")}
        </h2>
        <ul className="flex list-disc flex-col gap-2 pl-6">
          <li>{d("guide.after1")}</li>
          <li>{d("guide.after2")}</li>
        </ul>
      </section>

      <p>
        <Link to="/" className="underline">
          {d("guide.back")}
        </Link>
      </p>
    </main>
  );
}
