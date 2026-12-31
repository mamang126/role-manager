import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Board } from "./Board";

/** The game master's board of a room. */
export function BoardPage({ roomId }: { roomId: string }) {
  const { t } = useTranslation();
  return (
    <main
      id="main"
      className="flex flex-col gap-2 p-3 md:h-[calc(100dvh-3.5rem)] md:min-h-[32rem]"
    >
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">{t("board.title")}</h1>
        <Link to="/rooms/$roomId" params={{ roomId }} className="underline">
          {t("board.backToRoom")}
        </Link>
      </header>
      <Board audience="gm" roomId={roomId} />
    </main>
  );
}
