import {
  Button,
  applyTheme,
  getInitialTheme,
  type Theme,
} from "@role-manager/ui";
import { useQuery } from "@tanstack/react-query";
import {
  Link,
  Outlet,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { meQuery, signOut } from "../auth/session";
import { TermPanelProvider } from "../manual/TermPanel";

const linkClass =
  "inline-flex h-11 items-center rounded-md px-3 text-sm font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const activeProps = { className: `${linkClass} bg-secondary` };

/** Layout of every page: skip link, main navigation (wraps on small screens) and content. */
export function AppShell() {
  const { t } = useTranslation();
  const router = useRouter();
  const me = useQuery(meQuery).data;
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  // The table's screen shows the board and nothing else: no navigation, no links, no footer.
  const isScreen = useRouterState({
    select: (state) => state.location.pathname === "/display",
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

  return (
    <TermPanelProvider>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:rounded-md focus:bg-background focus:p-2"
      >
        {t("nav.skip")}
      </a>
      <header className="border-b border-border">
        <nav
          aria-label={t("nav.main")}
          className="mx-auto flex max-w-3xl flex-wrap items-center gap-1 px-2 py-1"
        >
          <Link to="/" className={`${linkClass} mr-auto text-base font-bold`}>
            {t("app.title")}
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
              {me.role === "admin" && (
                <Link
                  to="/admin"
                  className={linkClass}
                  activeProps={activeProps}
                >
                  {t("nav.admin")}
                </Link>
              )}
              <span className="px-2 text-sm text-muted-foreground">
                {t("nav.account", { name: me.name })}
              </span>
              <Button variant="outline" size="sm" onClick={logout}>
                {t("nav.logout")}
              </Button>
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
            </>
          )}
          <Button variant="ghost" size="sm" onClick={toggleTheme}>
            {theme === "dark" ? t("theme.toLight") : t("theme.toDark")}
          </Button>
        </nav>
      </header>
      <Outlet />
      <footer className="mx-auto max-w-3xl px-4 py-6 text-sm text-muted-foreground">
        <Link to="/licencias" className="underline">
          {t("legal.link")}
        </Link>
      </footer>
    </TermPanelProvider>
  );
}
