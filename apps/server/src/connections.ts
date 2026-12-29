/** What the registry needs from a WebSocket. */
export interface Closable {
  close(code?: number, reason?: string): void;
}

/** Open game sockets by user, so an administrator's action can cut them (F1-10). */
export interface ConnectionRegistry {
  /** Registers a socket. Returns the function that forgets it again. */
  add(userId: string, socket: Closable): () => void;
  /** Closes every socket of the user. Returns how many there were. */
  closeUser(userId: string, reason?: string): number;
  count(userId: string): number;
}

export function createConnectionRegistry(): ConnectionRegistry {
  const byUser = new Map<string, Set<Closable>>();
  return {
    add(userId, socket) {
      const sockets = byUser.get(userId) ?? new Set();
      sockets.add(socket);
      byUser.set(userId, sockets);
      return () => {
        sockets.delete(socket);
        if (sockets.size === 0) byUser.delete(userId);
      };
    },
    closeUser(userId, reason = "account_disabled") {
      const sockets = [...(byUser.get(userId) ?? [])];
      for (const socket of sockets) {
        try {
          // 4403: application code in the private range, "no longer allowed".
          socket.close(4403, reason);
        } catch {
          // Already closing: nothing to do.
        }
      }
      byUser.delete(userId);
      return sockets.length;
    },
    count: (userId) => byUser.get(userId)?.size ?? 0,
  };
}
