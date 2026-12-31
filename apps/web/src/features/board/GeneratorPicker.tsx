import { Button } from "@role-manager/ui";
import { useEffect, useRef } from "react";
import { useMapgenText } from "../../i18n/mapgen";

const CHOICES = ["realm", "town", "dungeon"] as const;

/** Asks which kind of map to generate. */
export function GeneratorPicker({
  onPick,
  onClose,
}: {
  onPick(choice: (typeof CHOICES)[number]): void;
  onClose(): void;
}) {
  const text = useMapgenText();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="mapgen-pick-title"
      onClose={onClose}
      className="m-auto w-[min(95vw,28rem)] rounded-lg border border-border bg-background p-4 text-foreground backdrop:bg-black/60"
    >
      <h2 id="mapgen-pick-title" className="mb-3 text-lg font-semibold">
        {text("pick.title")}
      </h2>
      <ul className="flex flex-col gap-2">
        {CHOICES.map((choice) => (
          <li key={choice}>
            <button
              type="button"
              aria-label={text(`pick.${choice}`)}
              aria-describedby={`mapgen-pick-${choice}`}
              onClick={() => onPick(choice)}
              className="flex w-full flex-col gap-1 rounded-md border border-border p-3 text-left hover:bg-muted"
            >
              <span className="font-medium">{text(`pick.${choice}`)}</span>
              <span
                id={`mapgen-pick-${choice}`}
                className="text-sm text-muted-foreground"
              >
                {text(`pick.${choice}Help`)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex justify-end">
        <Button
          type="button"
          variant="outline"
          onClick={() => dialog.current?.close()}
        >
          {text("cancel")}
        </Button>
      </div>
    </dialog>
  );
}
