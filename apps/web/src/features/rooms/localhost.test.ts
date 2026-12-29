import { describe, expect, test } from "bun:test";
import { pointsToLocalhost } from "./localhost";

describe("pointsToLocalhost", () => {
  test("detects this machine", () => {
    for (const url of [
      "http://localhost:3000/invite/x",
      "http://127.0.0.1:3000",
      "http://[::1]:3000",
      "http://0.0.0.0",
      "http://app.localhost",
    ]) {
      expect(pointsToLocalhost(url)).toBe(true);
    }
  });

  test("accepts addresses other devices can reach", () => {
    for (const url of [
      "http://192.168.1.20:3000/invite/x",
      "https://rol.example.com",
      "http://mesa.local:3000",
    ]) {
      expect(pointsToLocalhost(url)).toBe(false);
    }
    expect(pointsToLocalhost("not a url")).toBe(false);
  });
});
