// Lastro's own carousel (P-demonstrations-carousel), in the shape of shadcn/ui's
// (https://ui.shadcn.com/docs/components/carousel) without Embla: only the open item is mounted, so a heavy viewer loads
// one at a time, and items may differ in height without moving the page. The thumbnails are its tabs.
import { useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode, type TouchEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../../lib/utils";

export interface CarouselItem {
  title: string;
  thumbnail: ReactNode;
}

/** How far a finger goes sideways, in pixels, before it is a swipe. */
const SWIPE = 50;

/** Whether a finger there already moves something: a slider, a video's bar, the canvas or a box that scrolls sideways. */
function ownsSwipe(target: EventTarget, root: Element): boolean {
  for (let e = target as Element | null; e && e !== root; e = e.parentElement) {
    if (e.matches("input, video, [data-swipe='own']")) return true;
    if (e.scrollWidth > e.clientWidth && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true;
  }
  return false;
}

export function Carousel({
  heading,
  label,
  items,
  index,
  onIndex,
  children,
  words = (en) => en,
}: {
  heading: ReactNode;
  label: string;
  items: CarouselItem[];
  index: number;
  onIndex: (index: number) => void;
  /** The open item. */
  children: ReactNode;
  words?: (en: string, pt: string) => string;
}) {
  const id = useId();
  const strip = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number }>();
  const many = items.length > 1;

  // The panel keeps the tallest height it had at this width: a shorter item, or one still loading, never shortens the
  // page, which would make the browser scroll it up.
  useLayoutEffect(() => {
    const el = panel.current!;
    let width = el.clientWidth;
    let height = 0;
    const seen = new ResizeObserver(() => {
      if (el.clientWidth !== width) {
        width = el.clientWidth;
        height = 0;
        el.style.minHeight = "";
      }
      if (el.offsetHeight > height) {
        height = el.offsetHeight;
        el.style.minHeight = `${height}px`;
      }
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  // The open thumbnail is kept in view by scrolling the strip alone: scrollIntoView would move the page too.
  useLayoutEffect(() => {
    const el = strip.current;
    const open = el?.children[index] as HTMLElement | undefined;
    if (el && open) el.scrollLeft = open.offsetLeft - (el.clientWidth - open.offsetWidth) / 2;
  }, [index, items.length]);

  const go = (to: number) => {
    if (to >= 0 && to < items.length) onIndex(to);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.target as Element).closest("input, video, [data-swipe='own']")) return;
    e.preventDefault();
    go(index + step);
    // From a thumbnail, the focus goes with the open one.
    if (strip.current?.contains(e.target as Node)) (strip.current.children[index + step] as HTMLElement | undefined)?.focus({ preventScroll: true });
  };

  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0]!;
    touch.current = e.touches.length > 1 || ownsSwipe(e.target, panel.current!) ? undefined : { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e: TouchEvent) => {
    const from = touch.current;
    touch.current = undefined;
    if (!from) return;
    const dx = e.changedTouches[0]!.clientX - from.x;
    const dy = e.changedTouches[0]!.clientY - from.y;
    if (Math.abs(dx) >= SWIPE && Math.abs(dx) > 2 * Math.abs(dy)) go(index + (dx < 0 ? 1 : -1));
  };

  const step = (to: number, name: string, testId: string, icon: ReactNode) => (
    // aria-disabled, not disabled: the button keeps the focus at either end, so the arrow keys go on working.
    <button
      type="button"
      aria-label={name}
      aria-disabled={to < 0 || to >= items.length}
      onClick={() => go(to)}
      data-testid={testId}
      className="inline-flex size-9 items-center justify-center rounded-full border hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-transparent"
    >
      {icon}
    </button>
  );

  return (
    <div role="group" aria-roledescription={words("carousel", "carrossel")} aria-label={label} className="grid min-w-0 gap-4" onKeyDown={many ? onKeyDown : undefined}>
      <div className="flex min-h-7 items-center justify-between gap-3">
        {heading}
        {many && (
          <div className="flex shrink-0 items-center gap-2">
            <span className="mr-1 text-sm tabular-nums text-muted-foreground" data-testid="carousel-position">
              {index + 1} / {items.length}
            </span>
            {step(index - 1, words("Previous", "Anterior"), "carousel-previous", <ChevronLeft className="size-4" aria-hidden />)}
            {step(index + 1, words("Next", "Próxima"), "carousel-next", <ChevronRight className="size-4" aria-hidden />)}
          </div>
        )}
      </div>
      {many && (
        <div
          ref={strip}
          role="tablist"
          aria-label={label}
          data-testid="carousel-strip"
          className="relative flex min-w-0 gap-2 overflow-x-auto p-1 [scrollbar-width:none] motion-safe:scroll-smooth [&::-webkit-scrollbar]:hidden"
        >
          {items.map((x, k) => (
            <button
              key={k}
              type="button"
              role="tab"
              id={`${id}-${k}`}
              aria-selected={k === index}
              aria-controls={`${id}-panel`}
              aria-label={x.title}
              title={x.title}
              tabIndex={k === index ? 0 : -1}
              onClick={() => go(k)}
              data-testid="carousel-thumb"
              className={cn(
                "h-20 w-[8.5rem] shrink-0 overflow-hidden rounded-lg border text-left text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                k === index ? "ring-2 ring-foreground" : "opacity-60 hover:opacity-100",
              )}
            >
              {x.thumbnail}
            </button>
          ))}
        </div>
      )}
      <div
        ref={panel}
        role={many ? "tabpanel" : undefined}
        id={`${id}-panel`}
        aria-labelledby={many ? `${id}-${index}` : undefined}
        className="min-w-0 touch-pan-y touch-pinch-zoom"
        onTouchStart={many ? onTouchStart : undefined}
        onTouchEnd={many ? onTouchEnd : undefined}
        onTouchCancel={() => (touch.current = undefined)}
      >
        {children}
      </div>
    </div>
  );
}
