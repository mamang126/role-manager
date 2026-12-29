import { queryOptions } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { queryClient } from "../../lib/queryClient";

export interface Me {
  id: string;
  name: string;
  email: string;
  role: "admin" | "user";
}

export interface InstanceInfo {
  registration: "open" | "invite";
  hasUsers: boolean;
  publicUrl: string;
}

/** The signed-in user, or `null`. A 401 is an answer, not an error. */
export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: async (): Promise<Me | null> => {
    const res = await api<Me>("GET", "/api/me");
    return res.ok ? (res.data ?? null) : null;
  },
  staleTime: 60_000,
});

export const instanceQuery = queryOptions({
  queryKey: ["instance"],
  queryFn: async (): Promise<InstanceInfo | null> =>
    (await api<InstanceInfo>("GET", "/api/instance")).data ?? null,
});

export function signIn(email: string, password: string) {
  return api("POST", "/api/auth/sign-in/email", { email, password });
}

export function register(input: {
  name: string;
  email: string;
  password: string;
  invitation?: string;
}) {
  return api<{ ok: true; roomId?: string }>(
    "POST",
    "/api/auth/sign-up/email",
    input,
  );
}

/** Drops everything cached except who is signed in, which callers then set or refetch. */
function forgetAccountData() {
  queryClient.removeQueries({
    predicate: (query) => query.queryKey[0] !== "me",
  });
}

export async function signOut() {
  await api("POST", "/api/auth/sign-out", {});
  forgetAccountData();
  queryClient.setQueryData(meQuery.queryKey, null);
}

/** After signing in or up: forget the previous account's data and read the new session. */
export async function sessionChanged() {
  forgetAccountData();
  await queryClient.invalidateQueries({
    queryKey: meQuery.queryKey,
    refetchType: "all",
  });
}
