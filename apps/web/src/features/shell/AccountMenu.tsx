import { Link } from "@tanstack/react-router";
import { ChevronDown, LogOut, Moon, ShieldCheck, Sun } from "lucide-react";
import type { Theme } from "@role-manager/ui";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

const itemClass =
  "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** What is used once a day: administration, theme and leaving. Closes with Escape or outside. */
export function AccountMenu({
  name,
  isAdmin,
  theme,
  onTheme,
  onLogout,
}: {
  name: string;
  isAdmin: boolean;
  theme: Theme;
  onTheme(): void;
  onLogout(): void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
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
      className="relative"
      // Tabbing out of the menu closes it, so it never covers what has the focus.
      onBlur={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        aria-label={t("nav.account", { name })}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((was) => !was)}
        className="flex h-11 items-center gap-1 rounded-lg px-1.5 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          aria-hidden="true"
          className="grid size-8 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground"
        >
          {[...name.trim()][0]?.toUpperCase()}
        </span>
        <ChevronDown aria-hidden="true" className="size-4" />
      </button>
      <div
        id={panelId}
        hidden={!open}
        className="absolute right-0 top-full z-30 mt-1 w-60 rounded-xl border border-border bg-card p-2 shadow-lg"
      >
        <p className="truncate px-3 py-2 text-sm text-muted-foreground">
          {name}
        </p>
        {isAdmin && (
          <Link
            to="/admin"
            className={itemClass}
            onClick={() => setOpen(false)}
          >
            <ShieldCheck aria-hidden="true" className="size-5" />
            {t("nav.admin")}
          </Link>
        )}
        <button type="button" className={itemClass} onClick={onTheme}>
          {theme === "dark" ? (
            <Sun aria-hidden="true" className="size-5" />
          ) : (
            <Moon aria-hidden="true" className="size-5" />
          )}
          {theme === "dark" ? t("theme.toLight") : t("theme.toDark")}
        </button>
        <button type="button" className={itemClass} onClick={onLogout}>
          <LogOut aria-hidden="true" className="size-5" />
          {t("nav.logout")}
        </button>
      </div>
    </div>
  );
}
