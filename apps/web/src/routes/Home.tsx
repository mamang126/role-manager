import {
  Button,
  applyTheme,
  getInitialTheme,
  type Theme,
} from "@role-manager/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiStatus, WebSocketStatus } from "../features/status/StatusPanel";

export function Home() {
  const { t } = useTranslation();
  const [theme, setTheme] = useState<Theme>(getInitialTheme);

  function toggleTheme() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    applyTheme(next);
    setTheme(next);
  }

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 p-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{t("home.title")}</h1>
          <p className="text-muted-foreground">{t("home.subtitle")}</p>
        </div>
        <Button variant="outline" size="sm" onClick={toggleTheme}>
          {theme === "dark" ? t("theme.toLight") : t("theme.toDark")}
        </Button>
      </header>
      <section aria-labelledby="status-heading" className="flex flex-col gap-3">
        <h2 id="status-heading" className="text-xl font-semibold">
          {t("home.statusHeading")}
        </h2>
        <ul className="flex flex-col gap-3">
          <ApiStatus />
          <WebSocketStatus />
        </ul>
      </section>
    </main>
  );
}
