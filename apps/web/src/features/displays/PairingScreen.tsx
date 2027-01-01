import { Button } from "@role-manager/ui";
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDisplayText } from "../../i18n/displays";
import { QrCode } from "../rooms/QrCode";
import { askForCode, pairingState, type PairingRequest } from "./api";
import { remainingTime } from "./time";

/** How often the screen asks whether the game master has confirmed. */
const POLL_MS = 2000;

type Phase =
  | { name: "loading" }
  | { name: "shown"; request: PairingRequest; deadline: number }
  | { name: "expired" }
  | { name: "error"; reason: "failed" | "tooMany" | "wrongOrigin" };

/**
 * What `/display` shows without a credential: a code and a QR that expire. The screen asks
 * again by itself until the game master confirms, then calls `onPaired`.
 */
export function PairingScreen({ onPaired }: { onPaired: () => void }) {
  const d = useDisplayText();
  const [phase, setPhase] = useState<Phase>({ name: "loading" });
  const [now, setNow] = useState(() => Date.now());
  // A request in flight is not repeated (the development double render would make two).
  const asking = useRef(false);

  const request = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    setPhase({ name: "loading" });
    const result = await askForCode();
    asking.current = false;
    if (result.ok && result.data) {
      // From the length the server says, not from its clock: this screen's may differ.
      setPhase({
        name: "shown",
        request: result.data,
        deadline: Date.now() + result.data.expiresInMs,
      });
      setNow(Date.now());
      return;
    }
    setPhase({
      name: "error",
      reason:
        result.status === 429
          ? "tooMany"
          : result.error === "forbidden_origin"
            ? "wrongOrigin"
            : "failed",
    });
  }, []);

  useEffect(() => {
    void request();
  }, [request]);

  const shown = phase.name === "shown" ? phase : undefined;
  const deadline = shown?.deadline;
  useEffect(() => {
    if (deadline === undefined) return;
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(clock);
  }, [deadline]);

  // Ask whether it was confirmed. A request that ended gives way to a new code.
  const code = shown?.request.code;
  useEffect(() => {
    if (code === undefined) return;
    let stopped = false;
    const timer = setInterval(async () => {
      const result = await pairingState();
      if (stopped) return;
      if (result.ok && result.data?.status === "confirmed") onPaired();
      else if (
        !result.ok ||
        result.data?.status === "expired" ||
        result.data?.status === "revoked"
      ) {
        // Not found (404) or over: show the expired state, with a button for a new one.
        if (result.status !== 0) setPhase({ name: "expired" });
      }
    }, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [code, onPaired]);

  const remaining =
    deadline === undefined ? undefined : remainingTime(deadline - now);
  const over = remaining?.unit === "expired";

  return (
    <main
      id="main"
      aria-label={d("pairing.unpaired")}
      className="fixed inset-0 flex flex-col items-center justify-center gap-6 bg-[#0b1210] p-6 text-center text-white"
    >
      <h1 className="text-3xl font-bold">{d("pairing.title")}</h1>
      <p className="max-w-xl text-lg">{d("pairing.help")}</p>

      {phase.name === "loading" && <p role="status">{d("pairing.loading")}</p>}

      {shown && remaining && remaining.unit !== "expired" && (
        <div className="flex flex-col items-center gap-4">
          <p
            aria-label={d("pairing.codeLabel")}
            className="font-mono text-7xl font-bold tracking-[0.3em]"
          >
            {shown.request.code}
          </p>
          <QrCode text={shown.request.url} label={d("pairing.qr")} />
          <p role="status" className="text-lg">
            {remaining.unit === "min"
              ? d("pairing.expiresMin", { count: remaining.count })
              : d("pairing.expiresSec", { count: remaining.count })}
          </p>
        </div>
      )}

      {(phase.name === "expired" || over) && (
        <div className="flex flex-col items-center gap-3">
          <p role="status" className="text-lg">
            {d("pairing.expired")}
          </p>
          <Button size="lg" onClick={() => void request()}>
            {d("pairing.renew")}
          </Button>
        </div>
      )}

      <Link to="/ayuda/pantalla" className="text-lg underline">
        {d("screen.guideLink")}
      </Link>

      {phase.name === "error" && (
        <div className="flex flex-col items-center gap-3">
          <p role="alert" className="text-lg">
            {d(`pairing.${phase.reason}`)}
          </p>
          <Button size="lg" onClick={() => void request()}>
            {d("pairing.renew")}
          </Button>
        </div>
      )}
    </main>
  );
}
