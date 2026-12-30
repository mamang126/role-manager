import { describe, expect, test } from "bun:test";
import {
  awakeSupport,
  createScreenSession,
  type ScreenEnv,
} from "./screenMode";

function fakeEnv(
  options: {
    secure?: boolean;
    wakeLock?: boolean;
    fullscreen?: boolean | "refuses";
    lockRefuses?: boolean;
    audio?: boolean;
  } = {},
) {
  const { secure = true, wakeLock = true, fullscreen = true } = options;
  const listeners = new Set<() => void>();
  const log = { requests: 0, releases: 0, fullscreen: 0, resumed: 0 };
  const state = { visibility: "visible" };
  const sentinelFor = () => {
    const releasers: (() => void)[] = [];
    return {
      async release() {
        log.releases += 1;
        releasers.forEach((r) => r());
      },
      addEventListener(_type: "release", cb: () => void) {
        releasers.push(cb);
      },
    };
  };
  const env: ScreenEnv = {
    document: {
      documentElement: fullscreen
        ? {
            requestFullscreen: async () => {
              log.fullscreen += 1;
              if (fullscreen === "refuses") throw new Error("not allowed");
            },
          }
        : {},
      get visibilityState() {
        return state.visibility;
      },
      addEventListener: (_t, cb) => listeners.add(cb),
      removeEventListener: (_t, cb) => listeners.delete(cb),
    },
    navigator: wakeLock
      ? {
          wakeLock: {
            request: async () => {
              log.requests += 1;
              if (options.lockRefuses) throw new Error("refused");
              return sentinelFor();
            },
          },
        }
      : {},
    isSecureContext: secure,
    ...(options.audio
      ? {
          createAudio: () => ({
            resume: async () => {
              log.resumed += 1;
            },
          }),
        }
      : {}),
  };
  return {
    env,
    log,
    listeners,
    setVisibility(value: string) {
      state.visibility = value;
      listeners.forEach((cb) => cb());
    },
  };
}

describe("the tap that starts a screen", () => {
  test("with HTTPS it goes full screen, wakes the audio and keeps the screen on", async () => {
    const { env, log } = fakeEnv({ audio: true });
    const result = await createScreenSession(env).start();
    expect(result).toEqual({
      fullscreen: true,
      awake: true,
      awakeProblem: null,
      sound: true,
    });
    expect(log).toMatchObject({ fullscreen: 1, requests: 1, resumed: 1 });
  });

  test("without a secure context it does not ask for the wake lock and says why", async () => {
    const { env, log } = fakeEnv({ secure: false });
    const result = await createScreenSession(env).start();
    expect(result).toMatchObject({
      fullscreen: true,
      awake: false,
      awakeProblem: "insecure",
    });
    expect(log.requests).toBe(0);
  });

  test("a browser with none of it still starts, and tells what is missing", async () => {
    const { env } = fakeEnv({ wakeLock: false, fullscreen: false });
    const result = await createScreenSession(env).start();
    expect(result).toEqual({
      fullscreen: false,
      awake: false,
      awakeProblem: "unsupported",
      sound: false,
    });
  });

  test("a refusal of full screen or of the lock does not throw", async () => {
    const refused = fakeEnv({ fullscreen: "refuses", lockRefuses: true });
    const result = await createScreenSession(refused.env).start();
    expect(result).toMatchObject({
      fullscreen: false,
      awake: false,
      awakeProblem: "refused",
    });
  });

  test("the lock is asked for again when the page comes back, and let go when stopped", async () => {
    const { env, log, setVisibility, listeners } = fakeEnv();
    const session = createScreenSession(env);
    await session.start();
    expect(log.requests).toBe(1);
    // The browser releases it when the page is hidden; here the sentinel says so.
    setVisibility("hidden");
    expect(log.requests).toBe(1);
    // Still held (no release event): coming back does not ask twice.
    setVisibility("visible");
    expect(log.requests).toBe(1);
    session.stop();
    expect(log.releases).toBe(1);
    expect(listeners.size).toBe(0);
    setVisibility("visible");
    expect(log.requests).toBe(1);
  });

  test("after the browser released the lock, coming back asks again", async () => {
    let released: (() => void) | undefined;
    let requests = 0;
    const listeners = new Set<() => void>();
    let visibility = "visible";
    const env: ScreenEnv = {
      document: {
        documentElement: {},
        get visibilityState() {
          return visibility;
        },
        addEventListener: (_t, cb) => listeners.add(cb),
        removeEventListener: (_t, cb) => listeners.delete(cb),
      },
      navigator: {
        wakeLock: {
          request: async () => {
            requests += 1;
            return {
              release: async () => undefined,
              addEventListener: (_t: "release", cb: () => void) => {
                released = cb;
              },
            };
          },
        },
      },
      isSecureContext: true,
    };
    const session = createScreenSession(env);
    await session.start();
    expect(requests).toBe(1);
    visibility = "hidden";
    released?.();
    visibility = "visible";
    listeners.forEach((cb) => cb());
    await Promise.resolve();
    expect(requests).toBe(2);
    session.stop();
  });
});

describe("awakeSupport", () => {
  test("says whether the screen can be kept on before anyone taps", () => {
    expect(awakeSupport(fakeEnv().env)).toBeNull();
    expect(awakeSupport(fakeEnv({ secure: false }).env)).toBe("insecure");
    expect(awakeSupport(fakeEnv({ wakeLock: false }).env)).toBe("unsupported");
    // Without HTTPS the missing API is not the first thing to say.
    expect(awakeSupport(fakeEnv({ secure: false, wakeLock: false }).env)).toBe(
      "insecure",
    );
  });
});
