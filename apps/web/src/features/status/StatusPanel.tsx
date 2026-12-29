import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { fetchHealth } from "./api";
import { StatusBadge, type Tone } from "./StatusBadge";
import { createReconnectingSocket, wsUrl, type SocketState } from "./socket";

export function ApiStatus() {
  const { t } = useTranslation();
  const { data, isPending } = useQuery({
    queryKey: ["health"],
    queryFn: () => fetchHealth(),
    refetchInterval: 10_000,
  });
  const tone: Tone = isPending ? "pending" : data ? "ok" : "error";
  const text = isPending
    ? t("status.checking")
    : data
      ? t("status.ok")
      : t("status.error");
  return (
    <StatusBadge
      testId="api-status"
      label={t("status.api")}
      text={text}
      tone={tone}
    />
  );
}

export function WebSocketStatus() {
  const { t } = useTranslation();
  const [state, setState] = useState<SocketState>("connecting");
  useEffect(() => {
    const socket = createReconnectingSocket({
      url: wsUrl(window.location),
      onState: setState,
    });
    return () => socket.stop();
  }, []);
  const tone: Tone =
    state === "connected" ? "ok" : state === "failed" ? "error" : "pending";
  return (
    <StatusBadge
      testId="ws-status"
      label={t("status.ws")}
      text={t(`status.${state}`)}
      tone={tone}
    />
  );
}
