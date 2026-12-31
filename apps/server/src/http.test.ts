import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { clientIp, type TrustProxy } from "./http";

async function addressSeen(
  trustProxy: TrustProxy,
  headers: Record<string, string>,
): Promise<string> {
  const app = new Hono().get("/", (c) => c.text(clientIp(c, trustProxy)));
  return (await app.request("/", { headers })).text();
}

describe("client address for rate limits", () => {
  const headers = {
    "x-forwarded-for": "6.6.6.6, 10.0.0.1",
    "cf-connecting-ip": "203.0.113.7",
  };

  test("headers are ignored when there is no proxy", async () => {
    expect(await addressSeen(false, headers)).toBe("unknown");
  });

  test("behind a proxy it is the first one in X-Forwarded-For", async () => {
    expect(await addressSeen(true, headers)).toBe("6.6.6.6");
  });

  test("a configured header wins, and X-Forwarded-For cannot replace it", async () => {
    expect(await addressSeen("cf-connecting-ip", headers)).toBe("203.0.113.7");
    expect(
      await addressSeen("cf-connecting-ip", { "x-forwarded-for": "6.6.6.6" }),
    ).toBe("unknown");
  });
});
