// Terminal demonstrations as a terminal (P-compose-demonstrations-by-kind): a dark background, a monospaced font, the
// command line (the one that starts with $) set apart from the output, and in Unified the lines that entered and left.
import { cn } from "../../lib/utils";
import { terminalLines, terminalUnified, type TerminalLine } from "../../lib/compose";
import { SideCaption } from "./stage";

type Words = (en: string, pt: string) => string;
export type TerminalView = "side" | "unified" | "before" | "after";

/** One terminal window of lines. */
export function TerminalPane({ lines, label }: { lines: TerminalLine[]; label?: string }) {
  return (
    <pre className="overflow-x-auto rounded-md border border-zinc-800 bg-zinc-950 py-2 font-mono text-xs leading-relaxed text-zinc-100" data-testid="terminal" aria-label={label}>
      {lines.map((l, n) => (
        <div
          key={n}
          data-command={l.command || undefined}
          data-mark={l.mark}
          className={cn(
            "px-3",
            l.command && "font-semibold text-sky-300",
            l.mark === "added" && "bg-emerald-500/20 text-emerald-200",
            l.mark === "removed" && "bg-red-500/20 text-red-200 line-through decoration-red-400/60",
          )}
        >
          <span aria-hidden className="mr-2 inline-block w-2 text-zinc-500">
            {l.mark === "added" ? "+" : l.mark === "removed" ? "−" : ""}
          </span>
          {l.text || " "}
        </div>
      ))}
    </pre>
  );
}

/** A Terminal demonstration: the two terminals side by side, one side alone, or one terminal with the lines that changed marked. */
export function TerminalCompare({ view, before, after, words = (en) => en }: { view: TerminalView; before?: string; after?: string; words?: Words }) {
  const none = <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">{words("Nothing on this side.", "Nada deste lado.")}</p>;
  const side = (of: "before" | "after") => {
    const text = of === "after" ? after : before;
    const label = of === "after" ? words("After", "Depois") : words("Before", "Antes");
    return (
      <figure className="row-span-2 grid min-w-0 grid-rows-subgrid content-start gap-1" data-testid="compare-side" data-side={label}>
        <SideCaption side={of} words={words} />
        {text === undefined ? none : <TerminalPane lines={terminalLines(text)} label={label} />}
      </figure>
    );
  };
  return (
    <div className="min-w-0" data-testid="compare" data-mode={view}>
      {view === "unified" ? (
        <TerminalPane lines={terminalUnified(before, after)} label={words("Unified", "Unificado")} />
      ) : view === "before" || view === "after" ? (
        side(view)
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {side("before")}
          {side("after")}
        </div>
      )}
    </div>
  );
}
