// Lastro resizable columns: a row of columns with a draggable border between every two (P-015).
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { KEYBOARD_STEP, MIN_COLUMN_SHARE, columnsFor, normalize, resizeBorder, savedShares } from "../../lib/layout";
import { cn } from "../../lib/utils";

export interface Column {
  /** Stable id: names the column in tests and in the saved widths. */
  id: string;
  /** What the column holds, for the border's accessible name. */
  label: string;
  /** Default weight against the other columns (default 1). */
  weight?: number;
  className?: string;
  children: ReactNode;
}

const storageKeyOf = (key: string, columns: Column[]) => `lastro:columns:${key}:${columns.map((c) => c.id).join("|")}`;

function load(key: string, defaults: number[]): number[] {
  try {
    return savedShares(localStorage.getItem(key), defaults.length) ?? defaults;
  } catch {
    return defaults;
  }
}

/** The number of columns for the current window width (`columnsFor`), following resizes. */
export function useColumnCount(): 1 | 2 | 3 {
  const [count, setCount] = useState(() => (typeof window === "undefined" ? 1 : columnsFor(window.innerWidth)));
  useEffect(() => {
    const update = () => setCount(columnsFor(window.innerWidth));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return count;
}

/**
 * Columns side by side, with a border between every two that the reader drags (or moves with the arrow keys) to
 * resize them. The widths are kept in this browser's localStorage, per set of columns, so they survive a reload;
 * a double click on a border puts the defaults back.
 */
export function ResizableColumns({ storageKey, columns, className }: { storageKey: string; columns: Column[]; className?: string }) {
  const key = storageKeyOf(storageKey, columns);
  const defaults = normalize(columns.map((c) => c.weight ?? 1));
  const [shares, setShares] = useState(() => load(key, defaults));
  const row = useRef<HTMLDivElement>(null);
  const drag = useRef<{ border: number; x: number; start: number[]; width: number } | null>(null);

  useEffect(() => setShares(load(key, defaults)), [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useCallback(
    (next: number[]) => {
      try {
        localStorage.setItem(key, JSON.stringify(next.map((s) => Math.round(s * 10000) / 10000)));
      } catch {
        /* private mode: widths last until the reload */
      }
    },
    [key],
  );

  const onPointerDown = (border: number) => (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const seps = row.current?.querySelectorAll<HTMLElement>(":scope > [role=separator]") ?? [];
    const sepWidth = [...seps].reduce((n, s) => n + s.offsetWidth, 0);
    drag.current = { border, x: e.clientX, start: shares, width: Math.max(1, (row.current?.clientWidth ?? 1) - sepWidth) };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    setShares(resizeBorder(d.start, d.border, (e.clientX - d.x) / d.width, MIN_COLUMN_SHARE));
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    drag.current = null;
    e.currentTarget.releasePointerCapture(e.pointerId);
    setShares((s) => (save(s), s));
  };
  const onKeyDown = (border: number) => (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowLeft" ? -KEYBOARD_STEP : e.key === "ArrowRight" ? KEYBOARD_STEP : 0;
    if (!step) return;
    e.preventDefault();
    setShares((s) => {
      const next = resizeBorder(s, border, step, MIN_COLUMN_SHARE);
      save(next);
      return next;
    });
  };
  const reset = () => {
    setShares(defaults);
    try {
      localStorage.removeItem(key);
    } catch {
      /* nothing saved */
    }
  };

  return (
    <div ref={row} className={cn("flex min-w-0 items-stretch", className)} data-testid="columns" data-columns={columns.length}>
      {columns.map((c, i) => {
        const before = shares.slice(0, i + 1).reduce((a, b) => a + b, 0);
        return [
          <div key={c.id} className={cn("min-w-0", c.className)} style={{ flex: `${shares[i]} 1 0px` }} data-testid="column" data-column={c.id}>
            {c.children}
          </div>,
          i < columns.length - 1 && (
            <div
              key={`${c.id}:border`}
              role="separator"
              aria-orientation="vertical"
              aria-label={`Resize ${c.label} and ${columns[i + 1]!.label}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(before * 100)}
              tabIndex={0}
              data-testid="column-border"
              className="group relative w-3 shrink-0 cursor-col-resize touch-none select-none focus-visible:outline-none"
              onPointerDown={onPointerDown(i)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onKeyDown={onKeyDown(i)}
              onDoubleClick={reset}
            >
              <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-border transition-colors group-hover:w-0.5 group-hover:bg-brass group-focus-visible:w-0.5 group-focus-visible:bg-ring" aria-hidden />
            </div>
          ),
        ];
      })}
    </div>
  );
}
