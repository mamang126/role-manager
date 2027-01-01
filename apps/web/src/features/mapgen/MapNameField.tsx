import { useId } from "react";
import { useMapgenText } from "../../i18n/mapgen";

/** The name typed by the game master or, if there is none, the made-up one. */
export const mapName = (typed: string | null, generated: string) =>
  typed?.trim() || generated;

interface MapNameFieldProps {
  label: string;
  /** What the game master typed; `null` while the made-up name is followed. */
  typed: string | null;
  generated: string;
  maxLength: number;
  onChange(typed: string): void;
}

/** The name of the map, and of the scene made with it: the first thing in every generator. */
export function MapNameField({
  label,
  typed,
  generated,
  maxLength,
  onChange,
}: MapNameFieldProps) {
  const text = useMapgenText();
  const id = useId();
  return (
    <div className="mb-3 flex flex-col gap-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <label htmlFor={id} className="font-semibold">
          {label}
        </label>
        <span id={`${id}-help`} className="text-sm text-muted-foreground">
          {text("nameHelp")}
        </span>
      </div>
      <input
        id={id}
        type="text"
        value={typed ?? generated}
        placeholder={generated}
        maxLength={maxLength}
        aria-describedby={`${id}-help`}
        onChange={(event) => onChange(event.target.value)}
        className="h-11 w-full rounded-md border-2 border-primary bg-background px-3 text-xl font-semibold"
      />
    </div>
  );
}
