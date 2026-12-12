// Before-and-after comparison of one demonstration (P-024): side by side, a slider that uncovers the after over the
// before, onion skin, after only, a unified line diff of text, or the changed rows of an examples table.
import { useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "../../lib/utils";

export type CompareMode = "side" | "slider" | "onion" | "after" | "unified" | "rows";

export const COMPARE_LABELS: Record<CompareMode, [string, string]> = {
  side: ["Side by side", "Lado a lado"],
  slider: ["Slider", "Deslizar"],
  onion: ["Onion skin", "Sobreposição"],
  after: ["After only", "Só o depois"],
  unified: ["Unified", "Unificado"],
  rows: ["Changed rows", "Linhas que mudam"],
};

/** One side of a demonstration: a picture, a video or text (none when the side does not exist, as before an add). */
export type CompareSide = { type: "image" | "video"; src: string; alt: string } | { type: "text"; text: string } | undefined;

export interface CompareRow {
  input: string;
  before: string;
  after: string;
  changed: boolean;
}

/** The lines of two texts as a unified diff (longest common subsequence). */
export function unifiedLines(before: string, after: string): { kind: "same" | "removed" | "added"; text: string }[] {
  const a = before ? before.split("\n") : [];
  const b = after ? after.split("\n") : [];
  const L = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i]![j] = a[i] === b[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const out: { kind: "same" | "removed" | "added"; text: string }[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      out.push({ kind: "same", text: a[i]! });
      i++;
      j++;
    } else if (i < a.length && (j >= b.length || L[i + 1]![j]! >= L[i]![j + 1]!)) out.push({ kind: "removed", text: a[i++]! });
    else out.push({ kind: "added", text: b[j++]! });
  }
  return out;
}

function SideView({ side, label, empty }: { side: CompareSide; label: string; empty: string }) {
  return (
    <figure className="grid min-w-0 content-start gap-1" data-testid="compare-side" data-side={label}>
      <figcaption className="type-label uppercase tracking-wide">{label}</figcaption>
      <Media side={side} empty={empty} />
    </figure>
  );
}

function Media({ side, empty, className, style }: { side: CompareSide; empty: string; className?: string; style?: CSSProperties }) {
  if (!side) return <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">{empty}</p>;
  if (side.type === "image") return <img src={side.src} alt={side.alt} className={cn("max-w-full rounded-md border bg-background", className)} style={style} draggable={false} />;
  if (side.type === "video") return <video src={side.src} controls className={cn("max-w-full rounded-md border", className)} style={style} aria-label={side.alt} />;
  return <pre className={cn("overflow-x-auto rounded-md border bg-muted/40 p-3 font-mono text-xs leading-relaxed", className)} style={style}>{(side as { text: string }).text}</pre>;
}

/** Changed rows of an examples table; the toggle adds the rows around each change (its edges). */
function Rows({ rows, words }: { rows: CompareRow[]; words: (en: string, pt: string) => string }) {
  const [edges, setEdges] = useState(false);
  const shown = rows.filter((r, n) => r.changed || (edges && (rows[n - 1]?.changed || rows[n + 1]?.changed)));
  return (
    <div className="grid gap-2">
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <input type="checkbox" checked={edges} onChange={(e) => setEdges(e.target.checked)} data-testid="rows-edges" />
        {words("Show the rows around each change", "Mostrar as linhas em volta de cada mudança")}
      </label>
      <table className="w-full text-left text-sm" data-testid="compare-rows">
        <thead className="text-xs text-muted-foreground">
          <tr>
            <th className="py-1 pr-3 font-medium">{words("Input", "Entrada")}</th>
            <th className="py-1 pr-3 font-medium">{words("Before", "Antes")}</th>
            <th className="py-1 font-medium">{words("After", "Depois")}</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.input} className="border-t" data-changed={r.changed}>
              <td className="py-1 pr-3 font-mono text-xs">{r.input}</td>
              <td className={cn("py-1 pr-3", r.changed && "text-red-700 line-through dark:text-red-400")}>{r.before}</td>
              <td className={cn("py-1", r.changed && "font-medium text-emerald-700 dark:text-emerald-400")}>{r.after}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A demonstration's before and after in one view mode. */
export function Compare({
  mode,
  before,
  after,
  rows = [],
  words = (en) => en,
  explore,
}: {
  mode: CompareMode;
  before: CompareSide;
  after: CompareSide;
  rows?: CompareRow[];
  words?: (en: string, pt: string) => string;
  /** Wraps a picture so it can be opened in the canvas viewer. */
  explore?: (node: ReactNode) => ReactNode;
}) {
  const [pos, setPos] = useState(50);
  const B = words("Before", "Antes");
  const A = words("After", "Depois");
  const none = words("Nothing on this side.", "Nada deste lado.");
  const wrap = explore ?? ((n: ReactNode) => n);
  let body: ReactNode;
  if (mode === "rows") body = <Rows rows={rows} words={words} />;
  else if (mode === "after") body = wrap(<SideView side={after} label={A} empty={none} />);
  else if (mode === "unified") {
    const lines = unifiedLines(before?.type === "text" ? before.text : "", after?.type === "text" ? after.text : "");
    body = (
      <pre className="overflow-x-auto rounded-md border bg-muted/40 py-2 font-mono text-xs leading-relaxed" data-testid="compare-unified">
        {lines.map((l, n) => (
          <div key={n} data-kind={l.kind} className={cn("px-3", l.kind === "removed" && "bg-red-500/10 text-red-800 dark:text-red-300", l.kind === "added" && "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300")}>
            {l.kind === "removed" ? "- " : l.kind === "added" ? "+ " : "  "}
            {l.text}
          </div>
        ))}
      </pre>
    );
  } else if ((mode === "slider" || mode === "onion") && before?.type === "image" && after?.type === "image") {
    body = (
      <div className="grid gap-2">
        {wrap(
          <div className="relative w-fit max-w-full" data-testid={`compare-${mode}`}>
            <img src={before.src} alt={before.alt} className="block max-w-full rounded-md border" draggable={false} />
            <img
              src={after.src}
              alt={after.alt}
              className="absolute inset-0 h-full w-full rounded-md border"
              draggable={false}
              style={mode === "slider" ? { clipPath: `inset(0 ${100 - pos}% 0 0)` } : { opacity: pos / 100 }}
            />
            {mode === "slider" && <span aria-hidden className="absolute inset-y-0 w-0.5 bg-primary" style={{ left: `${pos}%` }} />}
          </div>,
        )}
        <input
          type="range"
          min={0}
          max={100}
          value={pos}
          onChange={(e) => setPos(Number(e.target.value))}
          aria-label={mode === "slider" ? words("Uncover the after", "Revelar o depois") : words("Opacity of the after", "Opacidade do depois")}
          data-testid="compare-range"
          className="w-full max-w-sm accent-primary"
        />
      </div>
    );
  } else
    body = (
      <div className="grid gap-3 md:grid-cols-2" data-testid="compare-side-by-side">
        <SideView side={before} label={B} empty={none} />
        {wrap(<SideView side={after} label={A} empty={none} />)}
      </div>
    );
  return (
    <div className="min-w-0" data-testid="compare" data-mode={mode}>
      {body}
    </div>
  );
}
