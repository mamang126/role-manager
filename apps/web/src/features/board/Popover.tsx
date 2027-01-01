import { useEffect, useId, useRef, useState, type ReactNode } from "react";

interface PopoverProps {
  /** What the button shows. */
  button: ReactNode;
  /** The button's accessible name, when its content does not say enough. */
  label?: string;
  /** Where the panel is anchored: `relative` (the default) to its own button. */
  rootClassName?: string;
  buttonClassName: string;
  panelClassName: string;
  /** Controlled use: the parent decides whether it is open. */
  open?: boolean;
  onOpenChange?(open: boolean): void;
  /** A press outside does not close it (a zone is being drawn on the board). */
  keepOpenOutside?: boolean;
  /** What is inside; a function gets what closes it. */
  children: ReactNode | ((close: () => void) => ReactNode);
}

/**
 * A button with a panel that closes with Escape, with a press outside or when the focus
 * leaves it, and gives the focus back to its button (like `AccountMenu`). The content stays
 * mounted while it is closed, so what was half typed in it is still there.
 */
export function Popover({
  button,
  label,
  rootClassName = "relative",
  buttonClassName,
  panelClassName,
  open: controlled,
  onOpenChange,
  keepOpenOutside = false,
  children,
}: PopoverProps) {
  const [inner, setInner] = useState(false);
  const open = controlled ?? inner;
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  function setOpen(next: boolean) {
    setInner(next);
    onOpenChange?.(next);
  }
  // The listeners read the latest of these without being set up again.
  const latest = useRef({ setOpen, keepOpenOutside });
  latest.current = { setOpen, keepOpenOutside };

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (latest.current.keepOpenOutside) return;
      if (!root.current?.contains(event.target as Node))
        latest.current.setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      latest.current.setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div
      ref={root}
      className={rootClassName}
      onBlur={(event) => {
        if (
          !keepOpenOutside &&
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
        className={buttonClassName}
      >
        {button}
      </button>
      <div id={panelId} hidden={!open} className={panelClassName}>
        {typeof children === "function"
          ? children(() => setOpen(false))
          : children}
      </div>
    </div>
  );
}
