import { publicMarks } from "../combat/marks";
import { Button } from "@role-manager/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDisplayText } from "../../i18n/displays";
import { DisplayTurns, useDisplayCombat } from "../combat/DisplayTurns";
import { currentDisplay } from "../displays/api";
import { PairingScreen } from "../displays/PairingScreen";
import {
  awakeSupport,
  browserScreenEnv,
  createScreenSession,
} from "../displays/screenMode";
import { TableRolls, useTableRolls } from "../dice/TableRolls";
import { Board } from "./Board";
import type { BoardConnectionStatus } from "./connection";

/** While the connection is down, how often the screen asks whether it was revoked. */
const RECHECK_MS = 5000;

type Phase = "checking" | "unpaired" | "paired";

/**
 * The first thing a paired screen shows over the board: one tap that goes full screen,
 * wakes the sound and keeps the device on (browsers only allow those after a tap). It
 * says in words what cannot be done on this device. After the tap it is gone, and the
 * page has no controls at all.
 */
function StartTap({ onStart }: { onStart: () => void }) {
  const d = useDisplayText();
  const env = useMemo(() => browserScreenEnv(), []);
  const problem = env ? awakeSupport(env) : "unsupported";
  return (
    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-[#0b1210]/90 p-6 text-center text-white">
      <Button size="lg" onClick={onStart} autoFocus>
        {d("screen.start")}
      </Button>
      <p className="max-w-xl text-lg">{d("screen.startHelp")}</p>
      {problem && (
        <p role="note" className="max-w-xl text-base">
          {d(`screen.${problem}`)}
        </p>
      )}
    </div>
  );
}

/**
 * Screen of the table. It carries no account: without a credential it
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
  const { combat, refresh: refreshCombat } = useDisplayCombat();
  const onStatus = useCallback(
    (next: BoardConnectionStatus) => {
      setStatus(next);
      if (next === "denied") setPhase("unpaired");
      // Whatever changed while it was away.
      if (next === "connected") refreshCombat();
    },
    [refreshCombat],
  );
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

  // The tap: full screen, sound and the device kept on (when the browser allows it).
  const [started, setStarted] = useState(false);
  const session = useRef<ReturnType<typeof createScreenSession> | null>(null);
  useEffect(() => () => session.current?.stop(), []);
  const start = useCallback(() => {
    const env = browserScreenEnv();
    if (env) {
      session.current?.stop();
      session.current = createScreenSession(env);
      void session.current.start();
    }
    setStarted(true);
  }, []);

  const onPaired = useCallback(() => {
    setStatus("connecting");
    setPhase("paired");
  }, []);

  const rolls = useTableRolls();

  if (phase === "checking") {
    return (
      <main
        id="main"
        aria-label={t("board.displayTitle")}
        className="fixed inset-0 flex items-center justify-center bg-[#0b1210] text-white"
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
      className="fixed inset-0 bg-[#0b1210]"
    >
      <Board
        audience="display"
        onStatus={onStatus}
        onRoll={rolls.onRoll}
        onCombat={refreshCombat}
        marks={publicMarks(combat)}
      />
      {combat && <DisplayTurns combat={combat} />}
      <TableRolls rolls={rolls.shown} />
      {!started && <StartTap onStart={start} />}
    </main>
  );
}
