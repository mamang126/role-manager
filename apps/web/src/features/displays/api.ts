import { queryOptions } from "@tanstack/react-query";
import { api } from "../../lib/api";

export interface PairingRequest {
  code: string;
  /** The link inside the QR. */
  url: string;
  expiresAt: number;
  expiresInMs: number;
}

export type PairingStatus = "pending" | "confirmed" | "expired" | "revoked";

export interface PairingState {
  status: PairingStatus;
  expiresAt: number;
  expiresInMs: number;
}

export interface FoundPairing {
  pairingId: string;
  userAgent: string;
  requestedAt: number;
  expiresAt: number;
}

export interface RoomDisplay {
  id: string;
  label: string;
  createdAt: number;
  lastSeenAt: number | null;
  revoked: boolean;
}

export const askForCode = () =>
  api<PairingRequest>("POST", "/api/displays/pairing");
export const pairingState = () =>
  api<PairingState>("GET", "/api/displays/pairing");
/** 200 if this browser is a paired screen that was not revoked. */
export const currentDisplay = () =>
  api<{ paired: true }>("GET", "/api/displays/current");
export const lookUpCode = (code: string) =>
  api<FoundPairing>("POST", "/api/displays/pairing/lookup", { code });
export const confirmPairing = (body: {
  pairingId: string;
  code: string;
  roomId: string;
  label: string;
}) => api<{ ok: true }>("POST", "/api/displays/pairing/confirm", body);

export const roomDisplaysQuery = (roomId: string) =>
  queryOptions({
    queryKey: ["room", roomId, "displays"],
    queryFn: async () =>
      (await api<RoomDisplay[]>("GET", `/api/rooms/${roomId}/displays`)).data ??
      [],
  });
