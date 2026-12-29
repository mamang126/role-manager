import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Layer, Stage } from "react-konva";
import { TOKEN_IDS, initialPosition } from "./constants";
import { ClockSync, sampleFromReply } from "./clock";
import { createLabSocket, labWsUrl, type LabSocketState } from "./labSocket";
import { LAB_MAP } from "./messages";
import { MapGrid } from "./MapGrid";
import { Token } from "./Token";
import { useWindowSize } from "./useWindowSize";

type Positions = Record<number, { x: number; y: number }>;

interface DisplayStats {
  received: number;
  lastLatency: number | null;
  avgLatency: number | null;
  rtt: number | null;
}

const LATENCY_WINDOW = 50;
const CLOCK_PROBE_MS = 1000;

/** Display (TV or tablet): shows the map fitted to the screen with the moves it receives. */
export default function DisplayLab() {
  const { t } = useTranslation();
  const size = useWindowSize();
  const [positions, setPositions] = useState<Positions>(() =>
    Object.fromEntries(TOKEN_IDS.map((id) => [id, initialPosition(id)])),
  );
  const [socketState, setSocketState] = useState<LabSocketState>("connecting");
  const [stats, setStats] = useState<DisplayStats>({
    received: 0,
    lastLatency: null,
    avgLatency: null,
    rtt: null,
  });

  useEffect(() => {
    const sync = new ClockSync();
    const latencies: number[] = [];
    const socket = createLabSocket({
      url: labWsUrl(window.location),
      onState: setSocketState,
      onMessage(msg, receivedAt) {
        if (msg.type === "lab.clock") {
          sync.add(sampleFromReply(msg, receivedAt));
          setStats((s) => ({ ...s, rtt: sync.best()?.rtt ?? null }));
          return;
        }
        setPositions((prev) => ({ ...prev, [msg.id]: { x: msg.x, y: msg.y } }));
        // Server stamp minus the estimated server time now = delay from the server to this screen.
        const serverNow = sync.serverNow(receivedAt);
        if (serverNow !== null) {
          latencies.push(serverNow - msg.serverTime);
          if (latencies.length > LATENCY_WINDOW) latencies.shift();
        }
        const avg = latencies.length
          ? latencies.reduce((sum, v) => sum + v, 0) / latencies.length
          : null;
        setStats((s) => ({
          received: s.received + 1,
          lastLatency: serverNow === null ? null : serverNow - msg.serverTime,
          avgLatency: avg,
          rtt: sync.best()?.rtt ?? null,
        }));
      },
    });
    const probe = () =>
      socket.send({ type: "lab.clock", clientTime: Date.now() });
    probe();
    const timer = setInterval(probe, CLOCK_PROBE_MS);
    return () => {
      clearInterval(timer);
      socket.stop();
    };
  }, []);

  // Fit the whole map into the screen, keeping its proportions.
  const scale = Math.min(
    size.width / LAB_MAP.width,
    size.height / LAB_MAP.height,
  );
  const fmt = (v: number | null) => (v === null ? "—" : String(Math.round(v)));
  const stateLabel = {
    connecting: t("lab.socket.connecting"),
    open: t("lab.socket.open"),
    closed: t("lab.socket.closed"),
  }[socketState];

  return (
    <div className="relative h-dvh w-dvw overflow-hidden bg-slate-900">
      <Stage
        width={size.width}
        height={size.height}
        scale={{ x: scale, y: scale }}
      >
        <MapGrid />
        <Layer listening={false}>
          {TOKEN_IDS.map((id) => (
            <Token
              key={id}
              id={id}
              draggable={false}
              position={positions[id]}
            />
          ))}
        </Layer>
      </Stage>
      <div className="absolute left-3 top-3 flex max-w-md flex-col gap-1 rounded-lg bg-white/90 p-3 text-sm text-slate-900 shadow">
        <h1 className="text-base font-bold">{t("lab.display.title")}</h1>
        <p>{stateLabel}</p>
        {stats.received === 0 ? (
          <p>{t("lab.display.waiting")}</p>
        ) : (
          <>
            <p>{t("lab.display.received", { count: stats.received })}</p>
            <p>
              {t("lab.display.latencyLast", { value: fmt(stats.lastLatency) })}
            </p>
            <p>
              {t("lab.display.latencyAvg", { value: fmt(stats.avgLatency) })}
            </p>
          </>
        )}
        <p>
          {stats.rtt === null
            ? t("lab.display.rttUnknown")
            : t("lab.display.rtt", { value: fmt(stats.rtt) })}
        </p>
        <p className="text-xs text-slate-600">{t("lab.display.method")}</p>
      </div>
    </div>
  );
}
