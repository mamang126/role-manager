/*
 * What the tap that starts a screen does (F4-12): full screen, sound, and keeping the
 * device awake. Each part may not exist (an old TV browser, a web without HTTPS): the
 * answer says what worked, so the page can tell the rest in words, and nothing throws.
 */

/** The parts of the browser this needs, so tests can give a fake one. */
export interface ScreenEnv {
  document: {
    documentElement: { requestFullscreen?: () => Promise<void> };
    visibilityState: string;
    fullscreenElement?: unknown;
    exitFullscreen?: () => Promise<void>;
    addEventListener(type: "visibilitychange", cb: () => void): void;
    removeEventListener(type: "visibilitychange", cb: () => void): void;
  };
  navigator: {
    wakeLock?: {
      request(type: "screen"): Promise<{
        release(): Promise<void>;
        addEventListener?(type: "release", cb: () => void): void;
      }>;
    };
  };
  /** `true` on HTTPS and on localhost. The wake lock only works there. */
  isSecureContext: boolean;
  /** Makes an audio context; its `resume()` inside a tap lets the page play sounds later. */
  createAudio?: () => { resume(): Promise<void> } | undefined;
}

export interface ScreenStartResult {
  fullscreen: boolean;
  /** The screen is being kept on. */
  awake: boolean;
  /** Why not, if not: the web is not on HTTPS, or the browser has no such function. */
  awakeProblem: "insecure" | "unsupported" | "refused" | null;
  sound: boolean;
}

/**
 * Whether this browser can keep the screen on at all, known before the tap so the page can
 * say what to do by hand. `null`: it can (the request itself may still be refused).
 */
export function awakeSupport(
  env: Pick<ScreenEnv, "isSecureContext" | "navigator">,
): "insecure" | "unsupported" | null {
  if (!env.isSecureContext) return "insecure";
  return env.navigator.wakeLock ? null : "unsupported";
}

export interface ScreenSession {
  /** To be called from a tap. Never rejects. */
  start(): Promise<ScreenStartResult>;
  /** Lets the screen turn off again and stops asking for it. */
  stop(): void;
}

export function createScreenSession(env: ScreenEnv): ScreenSession {
  let sentinel:
    | Awaited<
        ReturnType<NonNullable<ScreenEnv["navigator"]["wakeLock"]>["request"]>
      >
    | undefined;
  let wanted = false;
  let listening = false;

  async function keepAwake(): Promise<ScreenStartResult["awakeProblem"]> {
    if (!env.isSecureContext) return "insecure";
    const lock = env.navigator.wakeLock;
    if (!lock) return "unsupported";
    try {
      const next = await lock.request("screen");
      next.addEventListener?.("release", () => {
        if (sentinel === next) sentinel = undefined;
      });
      sentinel = next;
      return null;
    } catch {
      // Refused, for example because the battery is low or the tab is hidden.
      return "refused";
    }
  }

  // The browser lets the lock go when the page is hidden: ask again when it is back.
  const onVisible = () => {
    if (wanted && env.document.visibilityState === "visible" && !sentinel) {
      void keepAwake();
    }
  };

  return {
    async start() {
      wanted = true;
      if (!listening) {
        env.document.addEventListener("visibilitychange", onVisible);
        listening = true;
      }
      let fullscreen = false;
      try {
        const request = env.document.documentElement.requestFullscreen;
        if (request) {
          await request.call(env.document.documentElement);
          fullscreen = true;
        }
      } catch {
        // Not allowed (or not supported): the page still works, just not full screen.
      }
      let sound = false;
      try {
        const audio = env.createAudio?.();
        if (audio) {
          await audio.resume();
          sound = true;
        }
      } catch {
        // No sound; nothing on the screen needs it yet.
      }
      const problem = await keepAwake();
      return {
        fullscreen,
        awake: problem === null,
        awakeProblem: problem,
        sound,
      };
    },
    stop() {
      wanted = false;
      if (listening) {
        env.document.removeEventListener("visibilitychange", onVisible);
        listening = false;
      }
      const held = sentinel;
      sentinel = undefined;
      void held?.release().catch(() => undefined);
    },
  };
}

/** The real browser, or `undefined` outside one. */
export function browserScreenEnv(): ScreenEnv | undefined {
  if (typeof document === "undefined" || typeof navigator === "undefined") {
    return undefined;
  }
  return {
    document: document as unknown as ScreenEnv["document"],
    navigator: navigator as unknown as ScreenEnv["navigator"],
    isSecureContext: window.isSecureContext,
    createAudio: () => {
      const Context =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      return Context ? new Context() : undefined;
    },
  };
}
