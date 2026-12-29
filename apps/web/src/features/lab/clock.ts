/**
 * Clock offset estimate between this device and the server, from request/answer pairs.
 *
 * The device sends `clientTime` (its own clock) and the server answers with `serverTime`.
 * Round-trip time: rtt = receivedAt - clientTime.
 * Offset assuming the answer was produced halfway through the trip:
 *   offset = serverTime - (clientTime + rtt / 2)   (server clock minus device clock)
 * The error is at most rtt / 2. Tablet and TV clocks are not synced, so this is the only
 * honest way to compare times across devices.
 */
export interface ClockSample {
  rtt: number;
  offset: number;
}

export function sampleFromReply(
  reply: { clientTime: number; serverTime: number },
  receivedAt: number,
): ClockSample {
  const rtt = receivedAt - reply.clientTime;
  return { rtt, offset: reply.serverTime - (reply.clientTime + rtt / 2) };
}

/** Keeps the last `size` samples and uses the one with the smallest RTT (least queueing noise). */
export class ClockSync {
  private samples: ClockSample[] = [];

  constructor(private readonly size = 10) {}

  add(sample: ClockSample): void {
    this.samples.push(sample);
    if (this.samples.length > this.size) this.samples.shift();
  }

  best(): ClockSample | null {
    let best: ClockSample | null = null;
    for (const s of this.samples) {
      if (best === null || s.rtt < best.rtt) best = s;
    }
    return best;
  }

  /** Estimated server time for a device time (null until there is a sample). */
  serverNow(deviceNow: number): number | null {
    const best = this.best();
    return best === null ? null : deviceNow + best.offset;
  }
}
