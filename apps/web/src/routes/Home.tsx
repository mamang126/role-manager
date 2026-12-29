import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { meQuery } from "../features/auth/session";
import { ApiStatus, WebSocketStatus } from "../features/status/StatusPanel";

export function Home() {
  const { t } = useTranslation();
  const me = useQuery(meQuery).data;

  return (
    <main id="main" className="mx-auto flex max-w-xl flex-col gap-6 p-4 sm:p-6">
      <header>
        <h1 className="text-3xl font-bold">{t("home.title")}</h1>
        <p className="text-muted-foreground">{t("home.subtitle")}</p>
      </header>
      <p>
        {me ? (
          <>
            {t("home.welcome", { name: me.name })}{" "}
            <Link to="/rooms" className="underline">
              {t("home.goRooms")}
            </Link>
          </>
        ) : (
          t("home.guest")
        )}
      </p>
      <section aria-labelledby="status-heading" className="flex flex-col gap-3">
        <h2 id="status-heading" className="text-xl font-semibold">
          {t("status.heading")}
        </h2>
        <ul className="flex flex-col gap-3">
          <ApiStatus />
          <WebSocketStatus />
        </ul>
      </section>
    </main>
  );
}
