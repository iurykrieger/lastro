// The stage every demonstration is seen on: a toolbar with the views of its kind, the zoom (pictures only) and full
// screen, and the sentences that say what happens before and after. Pictures sit in panes that move together: dragging
// or scrolling one moves the other, so the same place of both sides stays in sight.
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Maximize2, Minimize2, Minus, Plus, Scan } from "lucide-react";
import { cn } from "../../lib/utils";

type Words = (en: string, pt: string) => string;
export interface Captions {
  before: string;
  after: string;
}

const MIN = 0.1;
const MAX = 8;
const clamp = (s: number) => Math.min(MAX, Math.max(MIN, s));

type StageState = { scale: number; setScale: (f: (s: number) => number) => void; full: boolean; captions?: Captions };
const Stage = createContext<StageState | undefined>(undefined);

/** The name of a side and, on a stage with sentences, what happens there. */
export function SideCaption({ side, words = (en) => en }: { side: "before" | "after"; words?: Words }) {
  const says = useContext(Stage)?.captions?.[side];
  return (
    <figcaption className={cn("grid gap-0.5", says && "rounded-md px-3 py-2", says && (side === "after" ? "bg-proved-soft" : "bg-muted/60"))}>
      <span className={cn("type-label uppercase tracking-wide", side === "after" && "text-proved")}>{side === "after" ? words("After", "Depois") : words("Before", "Antes")}</span>
      {says && (
        <span className="text-sm font-medium" data-testid="demo-caption" data-side={side}>
          {says}
        </span>
      )}
    </figcaption>
  );
}

/** Both sentences, for the views that draw both sides in one picture or table. */
export function BothCaptions({ words }: { words?: Words }) {
  const c = useContext(Stage)?.captions;
  if (!c?.before && !c?.after) return null;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {(["before", "after"] as const).map((side) => c[side] && <figure key={side} className="grid"><SideCaption side={side} words={words} /></figure>)}
    </div>
  );
}

/** A picture of a demonstration: in a pane that zooms and moves on a stage, as it is off one (a page made to be photographed). */
export function Pan({ children }: { children: ReactNode }) {
  const stage = useContext(Stage);
  return stage ? <Pane stage={stage}>{children}</Pane> : <div className="overflow-x-auto rounded-md border bg-background">{children}</div>;
}

/** At 100% the picture fits the pane's width, and the wheel or a finger over it scrolls the page: only zoomed in or in full screen does the pane scroll by itself. */
function Pane({ stage: { scale, setScale, full }, children }: { stage: StageState; children: ReactNode }) {
  const pane = useRef<HTMLDivElement>(null);
  const was = useRef(scale);
  const held = useRef<{ x: number; y: number; left: number; top: number }>();

  // Zooming keeps the middle of the pane in the middle.
  useLayoutEffect(() => {
    const el = pane.current!;
    const k = scale / was.current;
    was.current = scale;
    if (k === 1) return;
    el.scrollLeft = (el.scrollLeft + el.clientWidth / 2) * k - el.clientWidth / 2;
    el.scrollTop = (el.scrollTop + el.clientHeight / 2) * k - el.clientHeight / 2;
  }, [scale]);

  // Ctrl (or ⌘) and the wheel zoom; React's wheel listener is passive, so this one is added by hand.
  useEffect(() => {
    const el = pane.current!;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setScale((s) => s * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [setScale]);

  const grab = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch" || e.button !== 0) return; // a finger already scrolls it
    const el = e.currentTarget;
    held.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
    el.setPointerCapture(e.pointerId);
  };
  const drop = () => (held.current = undefined);
  return (
    <div
      ref={pane}
      data-testid="demo-pane"
      data-swipe={scale > 1 || full ? "own" : undefined}
      tabIndex={0}
      className={cn("min-w-0 cursor-grab rounded-md border bg-background active:cursor-grabbing", scale > 1 || full ? "overflow-auto" : "overflow-hidden", full ? "max-h-[calc(100dvh-11rem)]" : "max-h-[31rem]")}
      style={{ backgroundImage: "radial-gradient(hsl(var(--muted-foreground) / 0.22) 1px, transparent 1px)", backgroundSize: "16px 16px" }}
      onPointerDown={grab}
      onPointerMove={(e) => {
        const h = held.current;
        if (h) e.currentTarget.scrollTo(h.left - (e.clientX - h.x), h.top - (e.clientY - h.y));
      }}
      onPointerUp={drop}
      onPointerCancel={drop}
      onScroll={(e) => {
        const el = e.currentTarget;
        el.closest("[data-stage]")?.querySelectorAll("[data-testid='demo-pane']").forEach((o) => {
          if (o !== el && (o.scrollLeft !== el.scrollLeft || o.scrollTop !== el.scrollTop)) o.scrollTo(el.scrollLeft, el.scrollTop);
        });
      }}
    >
      {/* CSS zoom keeps the layout of 100% and draws it larger; a width in % is not zoomed, so it is given scaled. */}
      <div data-testid="demo-picture" className="mx-auto [&_img]:mx-auto [&_img]:block" style={{ zoom: scale, width: `${scale * 100}%` }}>
        {children}
      </div>
    </div>
  );
}

const TOOL = "inline-flex size-7 items-center justify-center rounded hover:bg-muted";

export function DemoStage<V extends string>({
  heading,
  title,
  views,
  view,
  onView,
  zoom,
  captions,
  words = (en) => en,
  children,
}: {
  heading: ReactNode;
  /** The demonstration's name, for the full screen. */
  title: string;
  views: { id: V; label: string }[];
  view: V;
  onView: (view: V) => void;
  /** Whether it is a picture, which zooms. */
  zoom: boolean;
  captions?: Captions;
  words?: Words;
  children: ReactNode;
}) {
  const [scale, set] = useState(1);
  const [full, setFull] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const [setScale] = useState(() => (f: (s: number) => number) => set((s) => clamp(f(s))));

  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFull(false);
      if (e.key !== "Tab") return;
      // The page behind is covered: the focus stays inside.
      const all = [...root.current!.querySelectorAll<HTMLElement>("button, input, summary, a[href], [tabindex='0']")].filter((x) => x.offsetParent);
      const edge = e.shiftKey ? all[0] : all.at(-1);
      if (document.activeElement !== edge) return;
      e.preventDefault();
      (e.shiftKey ? all.at(-1) : all[0])?.focus();
    };
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.documentElement.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [full]);

  /** The whole picture in its pane, never larger than its own 100%. */
  const fit = () => {
    const pane = root.current?.querySelector<HTMLElement>("[data-testid='demo-pane']");
    const picture = pane?.firstElementChild as HTMLElement | null | undefined;
    if (!pane || !picture) return;
    const room = parseFloat(getComputedStyle(pane).maxHeight);
    setScale((s) => Math.min(1, room / (picture.getBoundingClientRect().height / s)));
  };

  return (
    <Stage.Provider value={{ scale, setScale, full, captions }}>
      <div
        ref={root}
        data-stage
        data-testid="demo-stage"
        data-full={full}
        data-swipe={full ? "own" : undefined}
        {...(full ? { role: "dialog", "aria-modal": true, "aria-label": title } : {})}
        className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3", full && "fixed inset-0 z-[60] overflow-auto bg-background p-4")}
      >
        <div className="flex flex-wrap items-center gap-2" data-testid="demo-toolbar">
          {heading}
          <div role="radiogroup" aria-label={words("View", "Visualização")} className="inline-flex max-w-full overflow-x-auto rounded-md border bg-card p-0.5" data-testid="demo-modes">
            {views.map((v) => (
              <button
                key={v.id}
                type="button"
                role="radio"
                aria-checked={view === v.id}
                data-mode={v.id}
                onClick={() => onView(v.id)}
                className={cn("shrink-0 whitespace-nowrap rounded px-2 py-1 text-xs", view === v.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}
              >
                {v.label}
              </button>
            ))}
          </div>
          {zoom && (
            <div role="group" aria-label="Zoom" className="inline-flex items-center rounded-md border bg-card p-0.5" data-testid="demo-zoom" data-scale={scale.toFixed(2)}>
              <button type="button" className={TOOL} onClick={() => setScale((s) => s / 1.25)} aria-label={words("Zoom out", "Diminuir zoom")} data-testid="zoom-out">
                <Minus className="size-4" aria-hidden />
              </button>
              <span className="w-11 text-center font-mono text-xs tabular-nums" data-testid="zoom-percent">
                {Math.round(scale * 100)}%
              </span>
              <button type="button" className={TOOL} onClick={() => setScale((s) => s * 1.25)} aria-label={words("Zoom in", "Aumentar zoom")} data-testid="zoom-in">
                <Plus className="size-4" aria-hidden />
              </button>
              <button type="button" className={TOOL} onClick={fit} aria-label={words("Fit", "Ajustar")} title={words("Fit", "Ajustar")} data-testid="zoom-fit">
                <Scan className="size-4" aria-hidden />
              </button>
            </div>
          )}
          <button type="button" onClick={() => setFull((f) => !f)} className="inline-flex h-8 items-center gap-1.5 rounded-md border bg-card px-2.5 text-xs font-medium hover:bg-muted" data-testid="demo-full">
            {full ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
            {full ? words("Leave full screen", "Sair da tela cheia") : words("Full screen", "Tela cheia")}
          </button>
        </div>
        {children}
      </div>
    </Stage.Provider>
  );
}
