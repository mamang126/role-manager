import { Button } from "@role-manager/ui";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { parseBlocks } from "./blocks";
import { allEntriesQuery, entryQuery, type Entry } from "./api";
import { useHelpMode } from "./HelpMode";
import { buildResolver, segment } from "./quotes";

/*
 * Tap a term, read what it means, without leaving the page (MA-3). Reusable: wrap any screen in
 * `TermPanelProvider` and render text with `TermText`; the character sheet will do the same.
 * The panel is a native modal <dialog>: it traps the focus, closes with Escape, hides the page
 * from screen readers while it is open and gives the focus back to the term that opened it.
 * Terms inside the panel open further terms on a stack, and «Atrás» pops it.
 */

interface PanelApi {
  open(ref: string): void;
}
const PanelContext = createContext<PanelApi | undefined>(undefined);

/**
 * Text of an entry, as paragraphs, without tables: the short explanation for the panel. With
 * `passage`, it starts at the paragraph or heading that begins that way.
 */
function summaryOf(entry: Entry, passage?: string): string[] {
  const text =
    "text" in entry && entry.text
      ? entry.text.es
      : entry.type === "spell"
        ? entry.text.es
        : "";
  let blocks = parseBlocks(text);
  if (passage) {
    const start = blocks.findIndex(
      (b) =>
        (b.kind === "paragraph" || b.kind === "heading") &&
        b.text.startsWith(passage),
    );
    if (start >= 0) blocks = blocks.slice(start);
  }
  return blocks
    .filter((b) => b.kind === "paragraph")
    .slice(0, 3)
    .map((b) => (b.kind === "paragraph" ? b.text : ""));
}

/** Opens the panel for `ref` (`term/iniciativa`). Outside a provider it does nothing. */
export function useTermPanel(): PanelApi | undefined {
  return useContext(PanelContext);
}

const termButtonClass =
  "inline cursor-pointer rounded-sm font-medium text-primary underline decoration-dotted underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * A word of the game that opens its explanation: `<Term entry="term/iniciativa">Iniciativa</Term>`.
 * For labels on screen (a character sheet, a table header) that are not quoted in a text.
 */
export function Term({
  entry,
  children,
}: {
  entry: string;
  children: React.ReactNode;
}) {
  const panel = useTermPanel();
  const help = useHelpMode();
  // With the «?» off (inside a screen that has one) it is plain text, not a tab stop.
  if (!panel || (help && !help.on)) return <>{children}</>;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => panel.open(entry)}
      className={termButtonClass}
    >
      {children}
    </button>
  );
}

export function TermPanelProvider({ children }: { children: React.ReactNode }) {
  const [stack, setStack] = useState<string[]>([]);
  const trigger = useRef<Element | null>(null);
  const api = useMemo<PanelApi>(
    () => ({
      open(ref) {
        // The first term remembers who opened it; later ones keep that origin.
        setStack((s) => {
          if (s.length === 0) trigger.current = document.activeElement;
          return [...s, ref];
        });
      },
    }),
    [],
  );
  const close = useCallback(() => {
    setStack([]);
    // After the dialog closes, return to the term that was tapped.
    const el = trigger.current;
    if (el instanceof HTMLElement) queueMicrotask(() => el.focus());
  }, []);

  return (
    <PanelContext.Provider value={api}>
      {children}
      <TermDialog
        stack={stack}
        onBack={() => setStack((s) => s.slice(0, -1))}
        onClose={close}
      />
    </PanelContext.Provider>
  );
}

function TermDialog({
  stack,
  onBack,
  onClose,
}: {
  stack: string[];
  onBack: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const dialog = useRef<HTMLDialogElement>(null);
  const current = stack.at(-1);
  const [path = "", passage] = current?.split("#") ?? [];
  const [type = "", id = ""] = path.split("/");
  const { data, isPending } = useQuery({
    ...entryQuery(type, id),
    enabled: current !== undefined,
  });
  const entry = data?.data;

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (current !== undefined && !el.open) el.showModal();
    if (current === undefined && el.open) el.close();
  }, [current]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="term-panel-title"
      onClose={() => {
        if (current !== undefined) onClose();
      }}
      // A tap on the dimmed background closes it too.
      onClick={(event) => {
        if (event.target === event.currentTarget) dialog.current?.close();
      }}
      className="m-0 mt-auto max-h-[80vh] w-full max-w-none overflow-y-auto rounded-t-lg border border-border bg-background p-4 text-foreground shadow-lg backdrop:bg-black/50 sm:m-auto sm:max-w-lg sm:rounded-lg"
    >
      {current !== undefined && (
        <div className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-sm text-muted-foreground">
                {entry ? t(`manual.typeSingular.${entry.type}`) : ""}
              </p>
              <h2 id="term-panel-title" className="text-xl font-bold">
                {entry?.name.es ?? t("manual.loading")}
              </h2>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => dialog.current?.close()}
            >
              {t("manual.panel.close")}
            </Button>
          </div>
          {isPending && <p role="status">{t("manual.loading")}</p>}
          {!isPending && !entry && <p role="alert">{t("manual.notFound")}</p>}
          {entry && <PanelBody entry={entry} passage={passage} />}
          <div className="flex flex-wrap gap-2">
            {stack.length > 1 && (
              <Button variant="outline" onClick={onBack}>
                {t("manual.panel.back")}
              </Button>
            )}
            {entry && (
              <Button
                onClick={() => {
                  dialog.current?.close();
                  void navigate({
                    to: "/manual/$type/$id",
                    params: { type: entry.type, id: entry.id },
                  });
                }}
              >
                {t("manual.panel.full")}
              </Button>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}

function PanelBody({ entry, passage }: { entry: Entry; passage?: string }) {
  const paragraphs = summaryOf(entry, passage);
  return (
    <div className="flex flex-col gap-2">
      {paragraphs.map((p, i) => (
        <p key={i}>
          <TermText
            text={p}
            refs={entry.refs}
            context={paragraphs.join("\n\n")}
          />
        </p>
      ))}
    </div>
  );
}

/**
 * `text` with the names in quotes that point to one of `refs` as buttons that open the panel.
 * `context` is the whole text of the entry, which decides ambiguous names (see `quotes.ts`).
 */
export function TermText({
  text,
  refs,
  context = text,
}: {
  text: string;
  refs: readonly string[];
  context?: string;
}) {
  const panel = useContext(PanelContext);
  const all = useQuery(allEntriesQuery).data?.data;
  const names = useMemo(
    () =>
      refs.flatMap((ref) => {
        const [type, id] = ref.split("/");
        const name = all?.find((s) => s.type === type && s.id === id)?.name;
        return name ? [{ ref, name }] : [];
      }),
    [refs, all],
  );
  const resolve = useMemo(
    () => buildResolver(names, context),
    [names, context],
  );
  if (!panel || !all) return <>{text}</>;
  const conditions = names.filter((n) => n.ref.startsWith("condition/"));
  return (
    <>
      {segment(text, resolve, conditions).map((part, i) =>
        part.ref ? (
          <button
            key={i}
            type="button"
            aria-haspopup="dialog"
            onClick={() => panel.open(part.ref!)}
            className={termButtonClass}
          >
            {part.text}
          </button>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}
