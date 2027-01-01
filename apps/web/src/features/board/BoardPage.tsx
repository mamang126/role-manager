import { useTranslation } from "react-i18next";
import { Board } from "./Board";

/**
 * The game master's board of a room. It takes the whole screen: the site header is left out
 * (see `AppShell`) and the board has its own bar.
 */
export function BoardPage({ roomId }: { roomId: string }) {
  const { t } = useTranslation();
  return (
    <main id="main" className="flex h-dvh flex-col overflow-hidden">
      <h1 className="sr-only">{t("board.title")}</h1>
      <div className="min-h-0 flex-1">
        <Board audience="gm" roomId={roomId} />
      </div>
    </main>
  );
}
