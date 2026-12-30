import { useTranslation } from "react-i18next";
import { Board } from "./Board";

/**
 * Screen of the table (skeleton of F4-12). It carries no account: the pairing of F4-11 will
 * give the browser a read-only credential, and the server decides the room and what shows.
 */
export default function DisplayPage() {
  const { t } = useTranslation();
  return (
    <main
      id="main"
      aria-label={t("board.displayTitle")}
      className="fixed inset-0 bg-slate-900"
    >
      <Board audience="display" />
    </main>
  );
}
