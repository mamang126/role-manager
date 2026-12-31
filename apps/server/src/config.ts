import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { IMAGE_LIMITS } from "./images";

/** Default location of the compiled web, resolved relative to this module (Windows and Linux). */
const defaultWebDir = fileURLToPath(new URL("../../web/dist", import.meta.url));

/**
 * Largest request body the server accepts (passed to `Bun.serve` as `maxRequestBodySize`):
 * the biggest upload plus the multipart envelope. Everything else is small JSON.
 */
export const FORM_OVERHEAD_BYTES = 64 * 1024;
export const MAX_REQUEST_BYTES = IMAGE_LIMITS.maxBytes + FORM_OVERHEAD_BYTES;

/** True for the example value of `.env.example` and other well-known placeholders. */
export function isPlaceholderSecret(value: string): boolean {
  const v = value.trim().toLowerCase();
  return (
    v.startsWith("change-me") ||
    v.startsWith("changeme") ||
    v.startsWith("replace-me")
  );
}

export const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_PATH: z.string().min(1),
  /** Public origin of the instance, e.g. `https://rol.example.com`. WebSocket origins are compared with it. */
  PUBLIC_URL: z.url(),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32)
    .refine((v) => !isPlaceholderSecret(v), {
      message:
        'BETTER_AUTH_SECRET is still an example value. Generate your own, for example: bun -e "console.log(crypto.randomUUID()+crypto.randomUUID())" or: openssl rand -hex 32',
    }),
  /** Directory with the compiled web. Optional. */
  WEB_DIST_DIR: z.string().min(1).default(defaultWebDir),
  /** Mounts the F0-8 lab WebSocket (`/ws/lab`). Off by default; dev.ts turns it on. */
  LAB_ENABLED: z.stringbool().default(false),
  /** Key of GIPHY. Optional: without it there is no GIF search and the rest works (D-80). */
  GIPHY_API_KEY: z.string().trim().max(200).optional(),
  /** Behind a reverse proxy: take the client IP (rate limits) from `X-Forwarded-For`. */
  TRUST_PROXY: z.stringbool().default(false),
  /**
   * With `TRUST_PROXY`: header where the proxy puts the client IP, when it is not
   * `X-Forwarded-For`. Behind Cloudflare: `cf-connecting-ip`.
   */
  CLIENT_IP_HEADER: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]*$/)
    .optional(),
});

export interface ServerConfig {
  port: number;
  databasePath: string;
  publicUrl: string;
  betterAuthSecret: string;
  webDistDir: string;
  labEnabled: boolean;
  trustProxy: boolean;
  clientIpHeader?: string;
  giphyApiKey?: string;
  /** Folder that holds the database; uploaded files go in `assets/` inside it. */
  dataDir: string;
}

/** Validates the environment and returns the typed configuration. Throws a readable error if invalid. */
export function loadConfig(
  env: Record<string, string | undefined> = process.env,
): ServerConfig {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(
      `Invalid environment configuration:\n${z.prettifyError(result.error)}`,
    );
  }
  const e = result.data;
  return {
    port: e.PORT,
    databasePath: e.DATABASE_PATH,
    publicUrl: e.PUBLIC_URL,
    betterAuthSecret: e.BETTER_AUTH_SECRET,
    webDistDir: e.WEB_DIST_DIR,
    labEnabled: e.LAB_ENABLED,
    trustProxy: e.TRUST_PROXY,
    clientIpHeader: e.CLIENT_IP_HEADER || undefined,
    giphyApiKey: e.GIPHY_API_KEY || undefined,
    dataDir: dataDirFor(e.DATABASE_PATH),
  };
}

/**
 * Folder for uploaded files: the one that holds the database. An in-memory or `file:`
 * database has no real folder: files then go to a temporary folder of the system, never
 * into the working directory. A bare file name (`app.db`) is a real file in the working
 * directory, so its files stay next to it, as before (moving them to a temporary folder
 * would lose uploads on restart).
 */
export function dataDirFor(databasePath: string): string {
  const inMemory =
    databasePath === ":memory:" ||
    databasePath.startsWith("file:") ||
    databasePath.trim() === "";
  return inMemory
    ? join(tmpdir(), "role-manager-data")
    : dirname(resolve(databasePath));
}
