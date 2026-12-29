// Flowchart, Sequence and State machine demonstrations drawn from their Mermaid files (P-compose-demonstrations-by-kind).
// Mermaid is bundled with the app and imported only when a diagram is drawn: nothing comes from the network, and the
// drawing follows the app's light or dark theme. A file Mermaid cannot draw shows its error and its text.
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "../../lib/utils";
import { diagramMarks, diagramPane, unifiedSource, type DiagramMark } from "../../lib/compose";
import { Compare } from "./compare";
import { Pan, SideCaption } from "./stage";

type Words = (en: string, pt: string) => string;

/** The app's theme: data-theme on the root, else the system's preference. */
export function isDark(): boolean {
  if (typeof document === "undefined") return false;
  const t = document.documentElement.dataset.theme;
  if (t) return t === "dark";
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
}

const esc = (s: string) => s.replace(/[^\w-]/g, (c) => `\\${c}`);

/** Marks the drawn nodes and edges that entered or left, by the ids Mermaid gives them (<render id>-flowchart-<node>-<n>, L_<from>_<to>_<n>). */
function applyMarks(root: HTMLElement, marks: DiagramMark[]) {
  for (const m of marks) {
    if (m.mark === "same") continue;
    const sel =
      m.element === "node"
        ? `[id*="-flowchart-${esc(m.name)}-"], [id*="-state-${esc(m.name)}-"]`
        : (() => {
            const [a, b] = m.name.split("->").map((x) => esc(x!));
            return `[data-id^="L_${a}_${b}_"], [id*="-L_${a}_${b}_"]`;
          })();
    root.querySelectorAll(sel).forEach((el) => el.setAttribute("data-mark", m.mark));
  }
}

const MARK_CSS = `
[data-diagram] [data-mark="added"] :is(rect,polygon,circle,ellipse,path.basic,path) { stroke: rgb(22 163 74) !important; stroke-width: 2.5px !important; }
[data-diagram] path[data-mark="added"] { stroke: rgb(22 163 74) !important; stroke-width: 2.5px !important; }
[data-diagram] [data-mark="removed"] :is(rect,polygon,circle,ellipse,path) { stroke: rgb(220 38 38) !important; stroke-dasharray: 5 4; stroke-width: 2px !important; }
[data-diagram] path[data-mark="removed"] { stroke: rgb(220 38 38) !important; stroke-dasharray: 5 4; }
[data-diagram] [data-mark="removed"] { opacity: 0.75; }
`;

let seq = 0;
/** Mermaid keeps one global configuration: drawings are made one at a time. */
let queue: Promise<unknown> = Promise.resolve();
function draw(id: string, text: string): Promise<string> {
  const run = queue.then(async () => {
    const { default: mermaid } = await import("mermaid");
    mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: isDark() ? "dark" : "default", fontFamily: "inherit", suppressErrorRendering: true });
    return (await mermaid.render(id, text)).svg;
  });
  queue = run.catch(() => undefined);
  return run;
}

/** One Mermaid drawing; while Mermaid loads it says so, and on an error it shows the error and the text. */
export function MermaidDrawing({ text, marks = [], words = (en) => en, className }: { text: string; marks?: DiagramMark[]; words?: Words; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/[^\w]/g, "");
  const [state, setState] = useState<{ svg?: string; error?: string }>({});
  useEffect(() => {
    let live = true;
    setState({});
    (async () => {
      try {
        const svg = await draw(`mmd-${uid}-${++seq}`, text);
        if (live) setState({ svg });
      } catch (e) {
        if (live) setState({ error: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      live = false;
    };
  }, [text, uid]);
  useEffect(() => {
    if (host.current && state.svg) applyMarks(host.current, marks);
  }, [state.svg, marks]);
  if (state.error)
    return (
      <div className={cn("grid gap-2 rounded-md border border-fail/40 bg-fail-soft/30 p-3", className)} data-testid="diagram" data-state="error">
        <p className="text-sm text-fail" data-testid="diagram-error">
          {words("Mermaid could not draw this file: ", "O Mermaid não conseguiu desenhar este arquivo: ")}
          {state.error}
        </p>
        <pre className="overflow-x-auto rounded-md border bg-muted/40 p-3 font-mono text-xs leading-relaxed">{text}</pre>
      </div>
    );
  return (
    <div className={cn("min-w-0", className)} data-testid="diagram" data-state={state.svg ? "drawing" : "loading"} data-diagram>
      <style>{MARK_CSS}</style>
      {state.svg ? (
        <Pan>
          <div ref={host} className="p-3 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full" dangerouslySetInnerHTML={{ __html: state.svg }} />
        </Pan>
      ) : (
        <p className="text-xs text-muted-foreground">{words("Drawing…", "Desenhando…")}</p>
      )}
    </div>
  );
}

/** One side of a diagram: the drawing, or a note that this side does not exist. */
function Pane({ text, of, words }: { text?: string; of: "before" | "after"; words: Words }) {
  const label = of === "after" ? words("After", "Depois") : words("Before", "Antes");
  return (
    <figure className="row-span-2 grid min-w-0 grid-rows-subgrid content-start gap-1" data-testid="diagram-pane" data-side={label} data-shows={diagramPane({ text })}>
      <SideCaption side={of} words={words} />
      {text === undefined ? (
        <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground" data-testid="diagram-missing">
          {words("This side does not exist.", "Este lado não existe.")}
        </p>
      ) : (
        <MermaidDrawing text={text} words={words} />
      )}
    </figure>
  );
}

/** The names that entered and left, under the unified drawing. */
function Legend({ marks, words }: { marks: DiagramMark[]; words: Words }) {
  const changed = marks.filter((m) => m.mark !== "same");
  if (!changed.length) return <p className="text-xs text-muted-foreground">{words("Nothing entered or left.", "Nada entrou nem saiu.")}</p>;
  return (
    <ul className="flex flex-wrap gap-1.5 text-xs" data-testid="diagram-legend">
      {changed.map((m) => (
        <li
          key={`${m.element}:${m.name}`}
          data-mark={m.mark}
          data-element={m.element}
          data-name={m.name}
          className={cn(
            "rounded-full border px-2 py-0.5 font-mono",
            m.mark === "added" ? "border-emerald-600/50 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300" : "border-dashed border-red-600/60 bg-red-500/10 text-red-800 line-through dark:text-red-300",
          )}
        >
          {m.mark === "added" ? "+ " : "− "}
          {m.name.replace("->", " → ")}
        </li>
      ))}
    </ul>
  );
}

export type DiagramView = "side" | "unified" | "before" | "after" | "code";

/** A diagram demonstration in one view: both drawings, the unified drawing with its marks, one side alone, or the Mermaid code. */
export function DiagramCompare({ view, before, after, words = (en) => en }: { view: DiagramView; before?: string; after?: string; words?: Words }) {
  let body;
  if (view === "code") body = <Compare mode="unified" before={before === undefined ? undefined : { type: "text", text: before }} after={after === undefined ? undefined : { type: "text", text: after }} words={words} />;
  else if (view === "before" || view === "after") body = <Pane text={view === "after" ? after : before} of={view} words={words} />;
  else if (view === "unified") {
    const marks = diagramMarks(before, after);
    const text = unifiedSource(before, after);
    body =
      before === undefined || after === undefined ? (
        <div className="grid gap-3 md:grid-cols-2">
          <Pane text={before} of="before" words={words} />
          <Pane text={after} of="after" words={words} />
        </div>
      ) : (
        <div className="grid gap-2" data-testid="diagram-unified">
          <MermaidDrawing text={text} marks={marks} words={words} />
          <Legend marks={marks} words={words} />
        </div>
      );
  } else
    body = (
      <div className="grid gap-3 md:grid-cols-2">
        <Pane text={before} of="before" words={words} />
        <Pane text={after} of="after" words={words} />
      </div>
    );
  return (
    <div className="min-w-0" data-testid="compare" data-mode={view}>
      {body}
    </div>
  );
}
