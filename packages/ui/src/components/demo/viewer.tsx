// A demonstration explored like a design canvas (P-024): drag to pan, zoom with the buttons or Ctrl and the wheel,
// double-click to fit, maximize to the whole window and Esc to close; the dotted background follows the zoom.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Maximize2, Minimize2, Minus, Plus, Scan, X } from "lucide-react";
import { cn } from "../../lib/utils";

const MIN = 0.1;
const MAX = 8;
const clamp = (s: number) => Math.min(MAX, Math.max(MIN, s));

export function CanvasViewer({ children, title, onClose, words = (en) => en }: { children: ReactNode; title: string; onClose: () => void; words?: (en: string, pt: string) => string }) {
  const frame = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const [max, setMax] = useState(false);
  const drag = useRef<{ x: number; y: number } | null>(null);

  const fit = useCallback(() => {
    const f = frame.current;
    const c = content.current;
    if (!f || !c) return;
    const w = c.offsetWidth || 1;
    const h = c.offsetHeight || 1;
    const scale = clamp(Math.min((f.clientWidth - 32) / w, (f.clientHeight - 32) / h));
    setView({ scale, x: (f.clientWidth - w * scale) / 2, y: (f.clientHeight - h * scale) / 2 });
  }, []);

  useEffect(() => {
    const t = setTimeout(fit, 0);
    return () => clearTimeout(t);
  }, [fit, max]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Ctrl (or ⌘) and the wheel zoom around the pointer; React's wheel listener is passive, so this one is added by hand.
  useEffect(() => {
    const f = frame.current;
    if (!f) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = f.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      setView((v) => {
        const scale = clamp(v.scale * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
        return { scale, x: px - ((px - v.x) * scale) / v.scale, y: py - ((py - v.y) * scale) / v.scale };
      });
    };
    f.addEventListener("wheel", onWheel, { passive: false });
    return () => f.removeEventListener("wheel", onWheel);
  }, []);

  const zoom = (k: number) =>
    setView((v) => {
      const f = frame.current;
      const cx = (f?.clientWidth ?? 0) / 2;
      const cy = (f?.clientHeight ?? 0) / 2;
      const scale = clamp(v.scale * k);
      return { scale, x: cx - ((cx - v.x) * scale) / v.scale, y: cy - ((cy - v.y) * scale) / v.scale };
    });

  const dot = 16 * view.scale;
  const tool = "inline-flex size-8 items-center justify-center rounded-md border bg-background hover:bg-muted";
  return (
    <div
      role="dialog"
      aria-label={title}
      data-testid="demo-viewer"
      data-swipe="own"
      data-scale={view.scale.toFixed(2)}
      data-maximized={max}
      className={cn("grid grid-rows-[auto_1fr] overflow-hidden rounded-xl border bg-card", max ? "fixed inset-0 z-50 rounded-none" : "h-[28rem]")}
    >
      <div className="flex items-center gap-1 border-b p-2">
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{title}</span>
        <button type="button" className={tool} onClick={() => zoom(1 / 1.25)} aria-label={words("Zoom out", "Diminuir zoom")} data-testid="viewer-zoom-out">
          <Minus className="size-4" aria-hidden />
        </button>
        <span className="w-12 text-center font-mono text-xs tabular-nums" data-testid="viewer-zoom">
          {Math.round(view.scale * 100)}%
        </span>
        <button type="button" className={tool} onClick={() => zoom(1.25)} aria-label={words("Zoom in", "Aumentar zoom")} data-testid="viewer-zoom-in">
          <Plus className="size-4" aria-hidden />
        </button>
        <button type="button" className={tool} onClick={fit} aria-label={words("Fit", "Ajustar")} data-testid="viewer-fit">
          <Scan className="size-4" aria-hidden />
        </button>
        <button type="button" className={tool} onClick={() => setMax((m) => !m)} aria-label={max ? words("Restore", "Restaurar") : words("Maximize", "Maximizar")} data-testid="viewer-maximize">
          {max ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
        </button>
        <button type="button" className={tool} onClick={onClose} aria-label={words("Close", "Fechar")} data-testid="viewer-close">
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <div
        ref={frame}
        data-testid="viewer-frame"
        className="relative cursor-grab touch-none overflow-hidden active:cursor-grabbing"
        style={{
          backgroundImage: "radial-gradient(hsl(var(--muted-foreground) / 0.35) 1px, transparent 1px)",
          backgroundSize: `${dot}px ${dot}px`,
          backgroundPosition: `${view.x}px ${view.y}px`,
        }}
        onDoubleClick={fit}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX - view.x, y: e.clientY - view.y };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => drag.current && setView((v) => ({ ...v, x: e.clientX - drag.current!.x, y: e.clientY - drag.current!.y }))}
        onPointerUp={() => (drag.current = null)}
      >
        <div
          ref={content}
          data-testid="viewer-content"
          data-x={Math.round(view.x)}
          data-y={Math.round(view.y)}
          className="absolute left-0 top-0 w-max origin-top-left"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
