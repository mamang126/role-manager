import { applyTheme, getInitialTheme, type Theme } from "@role-manager/ui";
import { useQuery } from "@tanstack/react-query";
import {
  Link,
  Outlet,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { Dices, Moon, Sun } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { meQuery, signOut } from "../auth/session";
import { TermPanelProvider } from "../manual/TermPanel";
import { AccountMenu } from "./AccountMenu";

/** The game master's board of a room. */
const BOARD_PATH = new RegExp("^/rooms/[^/]+/board/?$");

const linkClass =
  "inline-flex h-11 items-center rounded-lg px-2.5 text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground sm:px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const activeProps = { className: `${linkClass} text-primary` };

/** Layout of every page: skip link, main navigation and content. */
export function AppShell() {
  const { t } = useTranslation();
  const router = useRouter();
  const me = useQuery(meQuery).data;
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  // The table's screen shows the board and nothing else: no navigation, no links, no footer.
  const isScreen = useRouterState({
    select: (state) => state.location.pathname === "/display",
  });
  // The game master's board has a bar of its own (R-3): the site header would take its room.
  const isBoard = useRouterState({
    select: (state) => BOARD_PATH.test(state.location.pathname),
  });

  function toggleTheme() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    applyTheme(next);
    setTheme(next);
  }

  async function logout() {
    await signOut();
    router.history.push("/login");
  }

  if (isScreen) return <Outlet />;
  if (isBoard)
    return (
      <TermPanelProvider>
        <Outlet />
      </TermPanelProvider>
    );

  return (
    <TermPanelProvider>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:rounded-md focus:bg-background focus:p-2"
      >
        {t("nav.skip")}
      </a>
      <header className="bg-card">
        <nav
          aria-label={t("nav.main")}
          className="mx-auto flex max-w-6xl flex-wrap items-center gap-0.5 px-2 py-1 sm:gap-1 sm:px-4"
        >
          <Link
            to="/"
            className="mr-auto inline-flex h-11 items-center gap-2 rounded-lg px-2 font-bold hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Dices aria-hidden="true" className="size-6 text-primary" />
            {/* The name does not fit next to the links on a phone. */}
            <span className="sr-only sm:not-sr-only">{t("app.title")}</span>
          </Link>
          {me ? (
            <>
              <Link to="/rooms" className={linkClass} activeProps={activeProps}>
                {t("nav.rooms")}
              </Link>
              <Link
                to="/characters"
                className={linkClass}
                activeProps={activeProps}
              >
                {t("nav.characters")}
              </Link>
              <Link
                to="/manual"
                className={linkClass}
                activeProps={activeProps}
              >
                {t("nav.manual")}
              </Link>
              <AccountMenu
                name={me.name}
                isAdmin={me.role === "admin"}
                theme={theme}
                onTheme={toggleTheme}
                onLogout={() => void logout()}
              />
            </>
          ) : (
            <>
              <Link
                to="/login"
                search={{ redirect: undefined }}
                className={linkClass}
              >
                {t("nav.login")}
              </Link>
              <Link
                to="/register"
                search={{ invitation: undefined }}
                className={linkClass}
              >
                {t("nav.register")}
              </Link>
              <button
                type="button"
                aria-label={
                  theme === "dark" ? t("theme.toLight") : t("theme.toDark")
                }
                onClick={toggleTheme}
                className={linkClass}
              >
                {theme === "dark" ? (
                  <Sun aria-hidden="true" className="size-5" />
                ) : (
                  <Moon aria-hidden="true" className="size-5" />
                )}
              </button>
            </>
          )}
        </nav>
      </header>
      <Outlet />
      <footer className="mx-auto max-w-6xl px-4 py-6 text-sm text-muted-foreground">
        <Link to="/licencias" className="underline">
          {t("legal.link")}
        </Link>
      </footer>
    </TermPanelProvider>
  );
}
