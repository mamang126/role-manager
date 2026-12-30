import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDisplayText } from "../../i18n/displays";
import { currentDisplay } from "../displays/api";
import { PairingScreen } from "../displays/PairingScreen";
import { Board } from "./Board";
import type { BoardConnectionStatus } from "./connection";

/** While the connection is down, how often the screen asks whether it was revoked. */
const RECHECK_MS = 5000;

type Phase = "checking" | "unpaired" | "paired";

/**
 * Screen of the table (F4-12 finishes it). It carries no account: without a credential it
 * asks to be paired (F4-11); with one, the server decides the room and what shows.
 */
export default function DisplayPage() {
  const { t } = useTranslation();
  const d = useDisplayText();
  const [phase, setPhase] = useState<Phase>("checking");

  useEffect(() => {
    let stopped = false;
    void currentDisplay().then((result) => {
      if (stopped) return;
      // A network failure is not "unpaired": the board retries by itself.
      setPhase(result.ok || result.status === 0 ? "paired" : "unpaired");
    });
    return () => {
      stopped = true;
    };
  }, []);

  // A revoked screen is cut with a close the board reads as `denied`. One that loses the
  // connection may have been revoked while it was offline, and a refused upgrade tells the
  // browser nothing: while it cannot connect, ask the server now and then.
  const [status, setStatus] = useState<BoardConnectionStatus>("connecting");
  const onStatus = useCallback((next: BoardConnectionStatus) => {
    setStatus(next);
    if (next === "denied") setPhase("unpaired");
  }, []);
  const disconnected = status === "reconnecting" || status === "offline";
  useEffect(() => {
    if (!disconnected) return;
    const timer = setInterval(() => {
      void currentDisplay().then((result) => {
        if (!result.ok && result.status === 401) setPhase("unpaired");
      });
    }, RECHECK_MS);
    return () => clearInterval(timer);
  }, [disconnected]);

  const onPaired = useCallback(() => {
    setStatus("connecting");
    setPhase("paired");
  }, []);

  if (phase === "checking") {
    return (
      <main
        id="main"
        aria-label={t("board.displayTitle")}
        className="fixed inset-0 flex items-center justify-center bg-slate-900 text-white"
      >
        <p role="status">{d("pairing.checking")}</p>
      </main>
    );
  }
  if (phase === "unpaired") return <PairingScreen onPaired={onPaired} />;
  return (
    <main
      id="main"
      aria-label={t("board.displayTitle")}
      className="fixed inset-0 bg-slate-900"
    >
      <Board audience="display" onStatus={onStatus} />
    </main>
  );
}
