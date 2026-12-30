/** What a person needs to recognise a device: its browser and its system. `null` if unknown. */
export interface DeviceSummary {
  browser: string | null;
  os: string | null;
}

/** Only the start counts, and the text is not trusted: it is cut before any pattern runs. */
const MAX_LENGTH = 300;

const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/\bEdg(?:e|A|iOS)?\//, "Edge"],
  [/\bOPR\/|\bOpera\b/, "Opera"],
  [/\bSamsungBrowser\//, "Samsung Internet"],
  [/\bFirefox\/|\bFxiOS\//, "Firefox"],
  // "HeadlessChrome" (test browsers) counts too, so no word boundary before "Chrome".
  [/\bCriOS\/|Chrome\//, "Chrome"],
  [/\bSafari\//, "Safari"],
];

// Android before Linux (its string says both), iOS before macOS (iPads say "Mac OS X").
const SYSTEMS: readonly (readonly [RegExp, string])[] = [
  [/\bWindows\b/, "Windows"],
  [/\bAndroid\b/, "Android"],
  [/\biPhone\b|\biPad\b|\biPod\b/, "iOS"],
  [/\bTizen\b/, "Tizen"],
  [/\bWeb0S\b|\bwebOS\b/i, "webOS"],
  [/\bCrOS\b/, "ChromeOS"],
  [/\bMac OS X\b|\bMacintosh\b/, "macOS"],
  [/\bLinux\b|\bX11\b/, "Linux"],
];

/** Browser and operating system out of a User-Agent string. Pure: the page shows the result as text. */
export function summarizeUserAgent(userAgent: string): DeviceSummary {
  const text = userAgent.slice(0, MAX_LENGTH);
  const find = (table: typeof BROWSERS) =>
    table.find(([pattern]) => pattern.test(text))?.[1] ?? null;
  return { browser: find(BROWSERS), os: find(SYSTEMS) };
}
