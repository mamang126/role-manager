import { queryOptions } from "@tanstack/react-query";
import { api } from "../../lib/api";

export interface Room {
  id: string;
  name: string;
  description: string;
  systemId: string;
  systemVersion: string;
  archived: boolean;
  createdAt: number;
  role: "gm" | "player";
}

export interface Member {
  userId: string;
  name: string;
  role: "gm" | "player";
  joinedAt: number;
}

export interface Invitation {
  id: string;
  createdAt: number;
  expiresAt: number;
  maxUses: number;
  uses: number;
  status: "active" | "expired" | "revoked" | "exhausted";
}

export const roomsQuery = queryOptions({
  queryKey: ["rooms"],
  queryFn: async () => (await api<Room[]>("GET", "/api/rooms")).data ?? [],
});

export const roomQuery = (id: string) =>
  queryOptions({
    queryKey: ["room", id],
    queryFn: () => api<Room>("GET", `/api/rooms/${id}`),
  });

export const membersQuery = (id: string) =>
  queryOptions({
    queryKey: ["room", id, "members"],
    queryFn: async () =>
      (await api<Member[]>("GET", `/api/rooms/${id}/members`)).data ?? [],
  });

export const invitationsQuery = (id: string) =>
  queryOptions({
    queryKey: ["room", id, "invitations"],
    queryFn: async () =>
      (await api<Invitation[]>("GET", `/api/rooms/${id}/invitations`)).data ??
      [],
  });
