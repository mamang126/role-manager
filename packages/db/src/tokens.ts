/** 256 random bits, URL-safe. Shown to the user once; only `hashToken` of it is stored. */
export function randomToken(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString(
    "base64url",
  );
}

/** SHA-256 in hex. Tokens are random 256-bit values, so a fast hash is enough. */
export function hashToken(token: string): string {
  return new Bun.CryptoHasher("sha256").update(token).digest("hex");
}
