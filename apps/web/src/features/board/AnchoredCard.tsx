import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import type { BoardViewControls } from "./BoardCanvas";
import { placeCard, type CardSide, type Rect } from "./cardPlacement";

/** What a card must not cover: the tools, the tray, the zoom buttons (they carry this mark). */
export const AVOID_ATTRIBUTE = "data-card-avoid";

interface AnchoredCardProps {
  id: string;
  /** The accessible name. */
  label: string;
  /** What the card is about, in map units. */
  anchor: Rect;
  controls: RefObject<BoardViewControls | null>;
  /** The sides to try, best first. */
  order?: readonly CardSide[];
  /** Not drawn (and out of reach) while something else, a drag, has the map. */
  hidden?: boolean;
  /** Escape, when nothing inside took it. */
  onEscape(): void;
  testId?: string;
  children: ReactNode;
}

/**
 * A small card next to something of the map that follows it when the view moves (R-4).
 * It is a sibling of the canvas, not part of it: the canvas is a picture, and the gestures
 * of the map must not see presses on the card. The place is set by hand on the element at
 * every change of the view, so a pan or a zoom costs no render.
 */
export function AnchoredCard({
  id,
  label,
  anchor,
  controls,
  order,
  hidden = false,
  onEscape,
  testId,
  children,
}: AnchoredCardProps) {
  const root = useRef<HTMLDivElement>(null);
  const latest = useRef({ anchor, order });
  latest.current = { anchor, order };

  const place = useCallback(() => {
    const el = root.current;
    const area = el?.parentElement;
    const view = controls.current;
    if (!el || !area || !view) return;
    const screen = view.toScreen(latest.current.anchor);
    if (!screen) return;
    const origin = area.getBoundingClientRect();
    const avoid: Rect[] = [];
    for (const item of document.querySelectorAll(`[${AVOID_ATTRIBUTE}]`)) {
      if (item.getClientRects().length === 0) continue;
      const r = item.getBoundingClientRect();
      avoid.push({
        x: r.left - origin.left,
        y: r.top - origin.top,
        width: r.width,
        height: r.height,
      });
    }
    const at = placeCard({
      anchor: screen,
      card: { width: el.offsetWidth, height: el.offsetHeight },
      bounds: { width: area.clientWidth, height: area.clientHeight },
      avoid,
      ...(latest.current.order ? { order: latest.current.order } : {}),
    });
    el.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`;
    el.dataset.side = at.side;
  }, [controls]);

  // After every render (the anchor or the content changed), before it is painted.
  useLayoutEffect(place);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    // One place per frame however many changes of the view arrive.
    let frame = 0;
    const later = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        place();
      });
    };
    const stop = controls.current?.subscribe(later);
    const observer = new ResizeObserver(later);
    observer.observe(el);
    if (el.parentElement) observer.observe(el.parentElement);
    return () => {
      stop?.();
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [controls, place]);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    onEscape();
  }

  return (
    <div
      ref={root}
      id={id}
      role="dialog"
      aria-label={label}
      aria-modal="false"
      // The focus goes to the card itself, and Tab from there to its buttons.
      tabIndex={-1}
      data-testid={testId}
      onKeyDown={onKeyDown}
      // Its own layer above the tray: what it is about may be under the tray's edge.
      className={`absolute left-0 top-0 z-30 w-[22rem] max-w-[calc(100%-1rem)] rounded-xl border border-border bg-card p-2 text-sm shadow-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        hidden ? "invisible" : ""
      }`}
    >
      {children}
    </div>
  );
}
