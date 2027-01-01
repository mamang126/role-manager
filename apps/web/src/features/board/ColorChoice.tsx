import { useTokenText } from "../../i18n/tokens";
import { TOKEN_COLORS } from "./tokenGeometry";

/**
 * The colours of a token, each a 44 px target. Each says its name in words for screen
 * readers: colour alone says nothing to everyone (NF-6).
 */
export function ColorChoice({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
}) {
  const tk = useTokenText();
  return (
    <div role="group" aria-label={label} className="flex flex-wrap">
      {TOKEN_COLORS.map((color) => (
        <button
          key={color.id}
          type="button"
          aria-pressed={color.value === value}
          onClick={() => onChange(color.value)}
          className="group grid size-11 place-items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            aria-hidden="true"
            className={`size-7 rounded-full border border-black/30 ${
              color.value === value
                ? "ring-2 ring-foreground ring-offset-2 ring-offset-card"
                : ""
            }`}
            style={{ backgroundColor: color.value }}
          />
          <span className="sr-only">{tk(`colors.${color.id}`)}</span>
        </button>
      ))}
    </div>
  );
}
