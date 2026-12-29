// Before-and-after comparison of one demonstration (P-024): side by side, a slider that uncovers the after over the
// before, onion skin, one side only, or a unified line diff of text. The other kinds' compositions sit beside it in demo/.
import { useState, type ReactNode } from "react";
import { cn } from "../../lib/utils";
import { Pan, SideCaption } from "./stage";

export type CompareMode = "side" | "slider" | "onion" | "before" | "after" | "unified";

type Words = (en: string, pt: string) => string;

/** One side of a demonstration: a picture, a video or text (none when the side does not exist, as before an add). */
export type CompareSide = { type: "image" | "video"; src: string; alt: string } | { type: "text"; text: string } | undefined;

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

function SideView({ side, of, empty, words }: { side: CompareSide; of: "before" | "after"; empty: string; words: Words }) {
  return (
    <figure className="row-span-2 grid min-w-0 grid-rows-subgrid content-start gap-1" data-testid="compare-side" data-side={of === "after" ? words("After", "Depois") : words("Before", "Antes")}>
      <SideCaption side={of} words={words} />
      <Media side={side} empty={empty} />
    </figure>
  );
}

function Media({ side, empty }: { side: CompareSide; empty: string }) {
  if (!side) return <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">{empty}</p>;
  if (side.type === "image")
    return (
      <Pan>
        <img src={side.src} alt={side.alt} className="max-w-full" draggable={false} />
      </Pan>
    );
  if (side.type === "video") return <video src={side.src} controls className="max-w-full rounded-md border" aria-label={side.alt} />;
  return <pre className="overflow-x-auto rounded-md border bg-muted/40 p-3 font-mono text-xs leading-relaxed">{(side as { text: string }).text}</pre>;
}

/** A demonstration's before and after in one view mode. */
export function Compare({
  mode,
  before,
  after,
  words = (en) => en,
}: {
  mode: CompareMode;
  before: CompareSide;
  after: CompareSide;
  words?: Words;
}) {
  const [pos, setPos] = useState(50);
  const none = words("Nothing on this side.", "Nada deste lado.");
  let body: ReactNode;
  if (mode === "before" || mode === "after") body = <SideView side={mode === "after" ? after : before} of={mode} empty={none} words={words} />;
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
        <Pan>
          <div className="relative mx-auto w-fit max-w-full" data-testid={`compare-${mode}`}>
            <img src={before.src} alt={before.alt} className="max-w-full" draggable={false} />
            <img
              src={after.src}
              alt={after.alt}
              className="absolute inset-0 h-full w-full"
              draggable={false}
              style={mode === "slider" ? { clipPath: `inset(0 ${100 - pos}% 0 0)` } : { opacity: pos / 100 }}
            />
            {mode === "slider" && <span aria-hidden className="absolute inset-y-0 w-0.5 bg-primary" style={{ left: `${pos}%` }} />}
          </div>
        </Pan>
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
        <SideView side={before} of="before" empty={none} words={words} />
        <SideView side={after} of="after" empty={none} words={words} />
      </div>
    );
  return (
    <div className="min-w-0" data-testid="compare" data-mode={mode} data-swipe={mode === "slider" ? "own" : undefined}>
      {body}
    </div>
  );
}
