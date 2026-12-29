// The Changes tab as one feed: where a jump lands and which intent and feature the screen is on. The two rules are
// pure (`spot`, `readingLine`); `useFeed` measures the page and applies them.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Route } from "./router";

/** The air left above a feature a jump lands on. */
const GAP = 16;
/** Where an intent's header sticks: under the app's header and whatever else the page keeps on top. */
const stuckAt = (head: Element | null | undefined) => (head ? parseFloat(getComputedStyle(head).top) || 0 : 0);

export interface Spot {
  intent: string;
  /** The feature on screen; none while the intent's Features tab is not open. */
  feature?: string;
}
export interface Box {
  intent: string;
  top: number;
  features: { id: string; top: number }[];
  /** Where the intent's features end. */
  end: number;
}

/**
 * The height the reader is reading at. It sits under the sticky headers and slides to the bottom of the window over
 * the last screen of the page, so the last intents get their turn even when they cannot reach the top.
 */
export function readingLine(top: number, view: number, left: number): number {
  const near = Math.min(1, Math.max(0, 1 - left / Math.max(1, view - top)));
  return top + near * (view - top);
}

/** The intent and the feature at the reading line: the last ones that start above it. */
export function spot(boxes: Box[], line: number): Spot | undefined {
  const box = boxes.findLast((b) => b.top <= line) ?? boxes[0];
  if (!box) return undefined;
  if (box.end <= line) return { intent: box.intent };
  const feature = (box.features.findLast((f) => f.top <= line) ?? box.features[0])?.id;
  return feature ? { intent: box.intent, feature } : { intent: box.intent };
}

const same = (a?: Spot, b?: Spot) => a?.intent === b?.intent && a?.feature === b?.feature;

/**
 * Follows the scroll of `feed` and jumps to the intent (and feature) the address names. After a jump the target stays
 * selected, and in place while the demonstrations above it load, until the reader scrolls, types or clicks. `layout`
 * changes with what the cards show (their open tabs), so a jump lands on what was just opened.
 */
export function useFeed(feed: RefObject<HTMLElement>, route: Route, target: Spot | undefined, pathOf: (s: Spot) => string, shown: boolean, layout: unknown) {
  const [at, setAt] = useState<Spot | undefined>(target);
  const pin = useRef<Spot>();
  const path = useRef(pathOf);
  path.current = pathOf;

  const land = useCallback(() => {
    const to = pin.current;
    const card = to && [...(feed.current?.querySelectorAll<HTMLElement>("[data-feed-intent]") ?? [])].find((e) => e.dataset.feedIntent === to.intent);
    if (!card) return;
    const blocks = [...card.querySelectorAll<HTMLElement>("[data-feed-feature]")];
    const n = blocks.findIndex((e) => e.dataset.feedFeature === to.feature);
    const head = card.querySelector<HTMLElement>("[data-feed-head]");
    // The first feature sits right under the intent's header: its jump shows the whole card.
    const y = n > 0 ? blocks[n]!.getBoundingClientRect().top - stuckAt(head) - (head?.offsetHeight ?? 0) - GAP : card.getBoundingClientRect().top - stuckAt(head);
    if (Math.abs(y) > 1) window.scrollBy({ top: y, behavior: "instant" });
  }, [feed]);

  const jump = useCallback(
    (to: Spot) => {
      pin.current = to;
      setAt((was) => (same(was, to) ? was : to));
      land();
    },
    [land],
  );

  useLayoutEffect(land, [layout, land]);

  // An address that names an intent (a link, the back button, a reload) jumps to it.
  useLayoutEffect(() => {
    if (target) jump(target);
  }, [route]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = feed.current;
    if (!el) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      if (pin.current) return;
      const boxes = [...el.querySelectorAll<HTMLElement>("[data-feed-intent]")].map((card): Box => {
        const list = card.querySelector<HTMLElement>("[data-feed-features]");
        return {
          intent: card.dataset.feedIntent!,
          top: card.getBoundingClientRect().top,
          features: [...card.querySelectorAll<HTMLElement>("[data-feed-feature]")].map((f) => ({ id: f.dataset.feedFeature!, top: f.getBoundingClientRect().top })),
          end: list?.getBoundingClientRect().bottom ?? 0,
        };
      });
      const root = document.documentElement;
      const heads = [...el.querySelectorAll<HTMLElement>("[data-feed-head]")];
      const top = stuckAt(heads[0]) + Math.max(0, ...heads.map((h) => h.offsetHeight));
      const now = spot(boxes, readingLine(top + 2 * GAP, root.clientHeight, root.scrollHeight - root.clientHeight - window.scrollY));
      if (!now) return;
      setAt((was) => (same(was, now) ? was : now));
      // At the top of the page nothing was read yet: the address stays the tab's.
      const to = `#/${path.current(now)}`;
      if (window.scrollY > 0 && location.hash !== to) history.replaceState(history.state, "", to);
    };
    const queue = () => (frame ||= requestAnimationFrame(read));
    const free = () => {
      pin.current = undefined;
    };
    const grown = new ResizeObserver(() => (pin.current ? land() : queue()));
    grown.observe(el);
    const inputs = ["wheel", "touchmove", "keydown", "pointerdown"] as const;
    for (const e of inputs) window.addEventListener(e, free, { passive: true, capture: true });
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    queue();
    return () => {
      cancelAnimationFrame(frame);
      grown.disconnect();
      for (const e of inputs) window.removeEventListener(e, free, { capture: true });
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
    };
  }, [feed, land, shown]);

  return { at, jump };
}
