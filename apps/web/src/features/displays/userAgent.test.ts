import { describe, expect, test } from "bun:test";
import { summarizeUserAgent } from "./userAgent";

describe("summarizeUserAgent", () => {
  const cases: [string, string, string | null, string | null][] = [
    [
      "Chrome on Windows",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      "Chrome",
      "Windows",
    ],
    [
      "a headless Chrome, as test browsers say it",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/126.0.0.0 Safari/537.36",
      "Chrome",
      "Windows",
    ],
    [
      "Edge on Windows",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0",
      "Edge",
      "Windows",
    ],
    [
      "Chrome on Android (it also says Linux)",
      "Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      "Chrome",
      "Android",
    ],
    [
      "Samsung Internet",
      "Mozilla/5.0 (Linux; Android 13; SM-T870) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/24.0 Chrome/117.0.0.0 Safari/537.36",
      "Samsung Internet",
      "Android",
    ],
    [
      "Firefox on Linux",
      "Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0",
      "Firefox",
      "Linux",
    ],
    [
      "Safari on an iPad (it says Mac OS X)",
      "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
      "Safari",
      "iOS",
    ],
    [
      "Safari on a Mac",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
      "Safari",
      "macOS",
    ],
    [
      "Chrome on iOS",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.0.0 Mobile/15E148 Safari/604.1",
      "Chrome",
      "iOS",
    ],
    [
      "a Samsung TV",
      "Mozilla/5.0 (SMART-TV; Linux; Tizen 7.0) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/7.0 Chrome/94.0.4606.31 TV Safari/537.36",
      "Samsung Internet",
      "Tizen",
    ],
  ];
  for (const [name, ua, browser, os] of cases) {
    test(name, () => {
      expect(summarizeUserAgent(ua)).toEqual({ browser, os });
    });
  }

  test("an empty or strange one says nothing instead of failing", () => {
    expect(summarizeUserAgent("")).toEqual({ browser: null, os: null });
    expect(summarizeUserAgent("curl/8.0")).toEqual({ browser: null, os: null });
  });

  test("only the start is read", () => {
    const long = `${"x".repeat(400)} Firefox/1 Windows`;
    expect(summarizeUserAgent(long)).toEqual({ browser: null, os: null });
  });
});
