import { CircleHelp } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import { useSheetText } from "../../i18n/sheetView";

/*
 * The «?» of a screen: while it is on, the terms that can be looked up are underlined and open
 * their explanation (D-87); off, they are plain text. It only affects what is inside the
 * provider, so the `Term`s of the rest of the app do not change. It starts on, and the choice
 * is remembered on the device.
 */

const STORAGE_KEY = "role-manager-help";

function readStored(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    // Storage may be unavailable (private mode): help stays on for this session.
    return true;
  }
}

interface HelpApi {
  on: boolean;
  toggle(): void;
}
const HelpContext = createContext<HelpApi | undefined>(undefined);

/** `undefined` outside a `HelpProvider`: there, terms always work. */
export function useHelpMode(): HelpApi | undefined {
  return useContext(HelpContext);
}

export function HelpProvider({ children }: { children: React.ReactNode }) {
  const [on, setOn] = useState(readStored);
  const toggle = useCallback(() => {
    setOn((was) => {
      try {
        localStorage.setItem(STORAGE_KEY, was ? "off" : "on");
      } catch {
        // Not remembered, but it still works for this session.
      }
      return !was;
    });
  }, []);
  const api = useMemo(() => ({ on, toggle }), [on, toggle]);
  return <HelpContext.Provider value={api}>{children}</HelpContext.Provider>;
}

/** The «?» switch. */
export function HelpToggle({ className = "" }: { className?: string }) {
  const s = useSheetText();
  const help = useHelpMode();
  if (!help) return null;
  return (
    <button
      type="button"
      aria-pressed={help.on}
      aria-label={s("helpToggle")}
      title={s("helpToggle")}
      onClick={help.toggle}
      className={`inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        help.on
          ? "bg-primary text-primary-foreground"
          : "bg-secondary text-secondary-foreground hover:bg-border"
      } ${className}`}
    >
      <CircleHelp aria-hidden="true" className="size-5" />
    </button>
  );
}

/** What the switch does: said while it is on, and announced when it changes. */
export function HelpNote() {
  const s = useSheetText();
  const help = useHelpMode();
  if (!help) return null;
  return (
    <p
      role="status"
      className={help.on ? "text-xs text-muted-foreground" : "sr-only"}
    >
      {help.on ? s("helpOn") : s("helpOff")}
    </p>
  );
}
