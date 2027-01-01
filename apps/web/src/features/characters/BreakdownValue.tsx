import type { Sheet } from "@role-manager/system-dnd5e";
import { Button } from "@role-manager/ui";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Term } from "../manual/TermPanel";
import { useNames } from "./labels";

type Breakdown = Sheet["armorClass"];

export const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);

/** A number of the sheet: touching it says where it comes from. */
export function BreakdownValue({
  label,
  breakdown,
  display,
  className = "text-xl font-bold",
  unstyled = false,
  children,
}: {
  /** What the number is, for the dialog title and for screen readers. */
  label: string;
  breakdown: Breakdown;
  /** How the total is written, if not as it is. */
  display?: string;
  className?: string;
  /** Leaves out the box around the number: the caller styles it. */
  unstyled?: boolean;
  /** Extra actions of the dialog (rolling); `close` dismisses it. */
  children?: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const text = display ?? String(breakdown.total);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`${label}: ${text}`}
        onClick={() => setOpen(true)}
        className={`min-h-11 min-w-11 cursor-pointer tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          unstyled ? "" : "rounded-md bg-secondary px-2 hover:bg-border"
        } ${className}`}
      >
        {text}
      </button>
      {open && (
        <BreakdownDialog
          label={label}
          breakdown={breakdown}
          total={text}
          onClose={() => setOpen(false)}
          actions={children}
        />
      )}
    </>
  );
}

function BreakdownDialog({
  label,
  breakdown,
  total,
  onClose,
  actions,
}: {
  label: string;
  breakdown: Breakdown;
  total: string;
  onClose: () => void;
  actions?: (close: () => void) => React.ReactNode;
}) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);
  const close = () => dialog.current?.close();

  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className="m-0 mt-auto max-h-[80vh] w-full max-w-none overflow-y-auto rounded-t-lg border border-border bg-background p-4 text-left text-base font-normal text-foreground shadow-lg backdrop:bg-black/50 sm:m-auto sm:max-w-sm sm:rounded-lg"
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-xl font-bold">
            {label}: {total}
          </h2>
          <Button variant="outline" size="sm" onClick={close}>
            {t("manual.panel.close")}
          </Button>
        </div>
        <BreakdownList breakdown={breakdown} />
        {actions?.(close)}
      </div>
    </dialog>
  );
}

/** Where a number comes from, one line per part. */
export function BreakdownList({ breakdown }: { breakdown: Breakdown }) {
  const { t } = useTranslation();
  const names = useNames();
  const source = (part: Breakdown["parts"][number]) => {
    if (part.source.startsWith("ability:")) {
      return t("characters.sheet.sources.ability", {
        ability: names.ability(part.source.slice("ability:".length)),
      });
    }
    return t(`characters.sheet.sources.${part.source as "base"}`);
  };
  return (
    <ul className="flex flex-col gap-1">
      {breakdown.parts.map((part, i) => (
        <li key={i} className="flex justify-between gap-3">
          <span>
            {source(part)}
            {part.name && (
              <>
                {": "}
                {part.ref ? (
                  <Term entry={part.ref}>{part.name}</Term>
                ) : (
                  part.name
                )}
              </>
            )}
          </span>
          <span className="tabular-nums">
            {i === 0 ? part.value : signed(part.value)}
          </span>
        </li>
      ))}
    </ul>
  );
}
