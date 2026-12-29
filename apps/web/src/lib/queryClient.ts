import { QueryClient } from "@tanstack/react-query";

/** Shared by the app and by route guards, which run outside React. */
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});
