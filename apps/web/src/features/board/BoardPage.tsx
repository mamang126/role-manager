import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Board } from "./Board";

/** The game master's board of a room. */
export function BoardPage({ roomId }: { roomId: string }) {
  const { t } = useTranslation();
  return (
    <main
      id="main"
      className="mx-auto flex max-w-5xl flex-col gap-3 p-4 sm:p-6"
    >
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{t("board.title")}</h1>
        <Link to="/rooms/$roomId" params={{ roomId }} className="underline">
          {t("board.backToRoom")}
        </Link>
      </header>
      <Board audience="gm" roomId={roomId} />
    </main>
  );
}
