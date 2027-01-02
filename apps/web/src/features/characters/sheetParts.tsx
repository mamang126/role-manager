import { useEffect, useRef } from "react";
import { Button } from "@role-manager/ui";
import { useTranslation } from "react-i18next";
import { useSheetText } from "../../i18n/sheetView";
import { Term } from "../manual/TermPanel";
import { SHEET_TERMS } from "./terms";

/** A label that opens its explanation when the manual has one (and the «?» is on). */
export function Label({
  term,
  children,
}: {
  term: string;
  children: React.ReactNode;
}) {
  const entry = SHEET_TERMS[term];
  return entry ? <Term entry={entry}>{children}</Term> : <>{children}</>;
}

/** A titled block of the sheet. */
export function Section({
  title,
  term,
  className = "",
  children,
}: {
  title: string;
  term?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`flex flex-col gap-2 ${className}`}>
      <h2 className="text-lg font-bold">
        {term ? <Label term={term}>{title}</Label> : title}
      </h2>
      {children}
    </section>
  );
}

/**
 * Limited things as dots: a full one is spent when touched and an empty one is recovered.
 * The count is also written, so it does not depend on the colour.
 */
export function Pips({
  name,
  left,
  max,
  busy,
  onDelta,
}: {
  name: string;
  left: number;
  max: number;
  busy: boolean;
  onDelta: (delta: 1 | -1) => void;
}) {
  const s = useSheetText();
  return (
    <div role="group" aria-label={name} className="flex flex-wrap">
      {Array.from({ length: max }, (_, i) => {
        const full = i < left;
        return (
          <button
            key={i}
            type="button"
            disabled={busy}
            aria-label={
              full ? s("spendUse", { name }) : s("recoverUse", { name })
            }
            onClick={() => onDelta(full ? 1 : -1)}
            className="inline-flex size-11 cursor-pointer items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            <span
              aria-hidden="true"
              className={`size-6 rounded-full border-2 border-primary ${
                full ? "bg-primary" : "bg-transparent"
              }`}
            />
          </button>
        );
      })}
    </div>
  );
}

/** A bottom sheet (or centred box on wide screens) that returns the focus when it closes. */
export function SheetDialog({
  label,
  onClose,
  width = "sm:max-w-sm",
  children,
}: {
  label: string;
  width?: string;
  onClose: () => void;
  children: (close: () => void) => React.ReactNode;
}) {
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
      className={`m-0 mt-auto max-h-[90vh] w-full max-w-none overflow-y-auto rounded-t-lg border border-border bg-background p-4 text-left text-base font-normal text-foreground shadow-lg backdrop:bg-black/50 sm:m-auto sm:rounded-lg ${width}`}
    >
      {children(close)}
    </dialog>
  );
}

/** The title row of a dialog with its close button. */
export function DialogHeading({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-start justify-between gap-2">
      <h2 className="text-xl font-bold">{title}</h2>
      <div className="flex items-center gap-1">
        {children}
        <Button variant="outline" size="sm" onClick={onClose}>
          {t("manual.panel.close")}
        </Button>
      </div>
    </div>
  );
}
