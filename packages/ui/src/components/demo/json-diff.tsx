// Data demonstrations in JSON as a tree whose objects and lists open and close (P-compose-demonstrations-by-kind). The
// Differences view compares both sides by the path of each value: a field that entered is green, one that left red, a
// changed value shows the old one struck beside the new, and the unchanged fields beside a change fold into a count.
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import { jsonDiff, struck, type JsonNode } from "../../lib/compose";
import { Compare } from "./compare";
import { CsvTable } from "./csv-table";
import { SideCaption } from "./stage";

type Words = (en: string, pt: string) => string;

const show = (v: unknown) => (typeof v === "string" ? JSON.stringify(v) : v === undefined ? "" : JSON.stringify(v));
const count = (v: unknown) => (Array.isArray(v) ? v.length : v && typeof v === "object" ? Object.keys(v).length : 0);
const brackets = (v: unknown) => (Array.isArray(v) ? ["[", "]"] : ["{", "}"]);

const TONE = {
  added: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
  removed: "bg-red-500/10 text-red-800 line-through decoration-red-500/60 dark:text-red-300",
  changed: "",
  same: "",
} as const;

function Key({ k }: { k: string }) {
  return k === "$" ? null : <span className="text-sky-700 dark:text-sky-300">{/^\d+$/.test(k) ? k : JSON.stringify(k)}: </span>;
}

/** A plain value, its objects and lists folding (closed below the first levels). */
function Plain({ k, v, depth }: { k: string; v: unknown; depth: number }) {
  if (v && typeof v === "object") {
    const [o, c] = brackets(v);
    const entries = Array.isArray(v) ? v.map((x, i) => [String(i), x] as const) : Object.entries(v as object);
    return (
      <details open={depth < 2} className="pl-4 [&>summary]:-ml-4">
        <summary className="cursor-pointer select-none">
          <Key k={k} />
          {o}
          <span className="text-muted-foreground">
            {" "}
            … {entries.length} {c}
          </span>
        </summary>
        {entries.map(([ck, cv]) => (
          <Plain key={ck} k={ck} v={cv} depth={depth + 1} />
        ))}
        <div className="-ml-4">{c}</div>
      </details>
    );
  }
  return (
    <div className="pl-4">
      <Key k={k} />
      <span>{show(v)}</span>
    </div>
  );
}

/** A JSON value as a tree that opens and closes. */
export function JsonTree({ value }: { value: unknown }) {
  return (
    <div className="overflow-x-auto rounded-md border bg-muted/30 py-2 pr-3 font-mono text-xs leading-relaxed" data-testid="json-tree">
      <Plain k="$" v={value} depth={0} />
    </div>
  );
}

function Fold({ nodes, words }: { nodes: JsonNode[]; words: Words }) {
  if (!nodes.length) return null;
  return (
    <details className="pl-4 text-muted-foreground" data-testid="json-fold" data-count={nodes.length}>
      <summary className="cursor-pointer select-none italic">
        {nodes.length} {nodes.length === 1 ? words("unchanged field", "campo sem mudança") : words("unchanged fields", "campos sem mudança")}
      </summary>
      {nodes.map((n) => (
        <Plain key={n.key} k={n.key} v={n.after} depth={9} />
      ))}
    </details>
  );
}

function DiffNode({ n, words }: { n: JsonNode; words: Words }): ReactNode {
  if (n.children) {
    const [o, c] = brackets(n.after);
    const changed = n.children.filter((x) => x.mark !== "same");
    const same = n.children.filter((x) => x.mark === "same");
    if (n.mark === "same")
      return (
        <details className="pl-4 [&>summary]:-ml-4" data-path={n.path} data-mark="same">
          <summary className="cursor-pointer select-none text-muted-foreground">
            <Key k={n.key} />
            {o} … {c} <span className="italic">{words(`${count(n.after)} unchanged`, `${count(n.after)} sem mudança`)}</span>
          </summary>
          {n.children.map((x) => (
            <Plain key={x.key} k={x.key} v={x.after} depth={9} />
          ))}
        </details>
      );
    return (
      <details open className="pl-4 [&>summary]:-ml-4" data-path={n.path} data-mark={n.mark}>
        <summary className="cursor-pointer select-none">
          <Key k={n.key} />
          {o}
        </summary>
        {changed.map((x) => (
          <DiffNode key={x.key} n={x} words={words} />
        ))}
        <Fold nodes={same} words={words} />
        <div className="-ml-4">{c}</div>
      </details>
    );
  }
  if (struck(n))
    return (
      <div className="pl-4" data-path={n.path} data-mark="changed" data-testid="json-value">
        <Key k={n.key} />
        <del className="rounded-sm bg-red-500/10 text-red-800 dark:text-red-300" data-testid="json-old">
          {show(n.before)}
        </del>{" "}
        <ins className="rounded-sm bg-emerald-500/10 text-emerald-800 no-underline dark:text-emerald-300" data-testid="json-new">
          {show(n.after)}
        </ins>
      </div>
    );
  const v = n.mark === "removed" ? n.before : n.after;
  return (
    <div className={cn("pl-4", TONE[n.mark])} data-path={n.path} data-mark={n.mark} data-testid="json-value">
      <span aria-hidden className="mr-1 inline-block w-2">
        {n.mark === "added" ? "+" : n.mark === "removed" ? "−" : ""}
      </span>
      <Key k={n.key} />
      {v && typeof v === "object" ? <span>{JSON.stringify(v)}</span> : <span>{show(v)}</span>}
    </div>
  );
}

/** The Differences view: both JSON values compared path by path. */
export function JsonDiff({ before, after, words = (en) => en }: { before: unknown; after: unknown; words?: Words }) {
  const root = jsonDiff(before, after);
  return (
    <div className="overflow-x-auto rounded-md border bg-muted/30 py-2 pr-3 font-mono text-xs leading-relaxed" data-testid="json-diff">
      {root.mark === "same" ? <p className="pl-3 text-muted-foreground">{words("Both sides are equal.", "Os dois lados são iguais.")}</p> : <DiffNode n={root} words={words} />}
    </div>
  );
}

export type DataView = "diff" | "side" | "text";

/**
 * A Data demonstration in one view: Differences (the JSON tree compared by path, or a CSV table with its marks), Side by
 * side (both trees or tables) and Text (the line diff of the files). A file that is not JSON shows as text.
 */
export function DataCompare({ view, before, after, csv = false, words = (en) => en }: { view: DataView; before?: string; after?: string; csv?: boolean; words?: Words }) {
  const parse = (t?: string) => {
    if (t === undefined) return { ok: true as const, value: undefined };
    try {
      return { ok: true as const, value: JSON.parse(t) as unknown };
    } catch {
      return { ok: false as const };
    }
  };
  const jb = parse(before);
  const ja = parse(after);
  const json = !csv && jb.ok && ja.ok;
  let body: ReactNode;
  if (view === "text" || (!csv && !json)) body = <Compare mode="unified" before={before === undefined ? undefined : { type: "text", text: before }} after={after === undefined ? undefined : { type: "text", text: after }} words={words} />;
  else if (view === "diff") body = csv ? <CsvTable before={before} after={after} words={words} /> : <JsonDiff before={jb.ok ? jb.value : undefined} after={ja.ok ? ja.value : undefined} words={words} />;
  else {
    const side = (of: "before" | "after", text?: string, v?: unknown) => (
      <figure className="row-span-2 grid min-w-0 grid-rows-subgrid content-start gap-1" data-testid="compare-side" data-side={of === "after" ? words("After", "Depois") : words("Before", "Antes")}>
        <SideCaption side={of} words={words} />
        {text === undefined ? (
          <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">{words("Nothing on this side.", "Nada deste lado.")}</p>
        ) : csv ? (
          <CsvTable only={text} words={words} />
        ) : (
          <JsonTree value={v} />
        )}
      </figure>
    );
    body = (
      <div className="grid gap-3 md:grid-cols-2">
        {side("before", before, jb.ok ? jb.value : undefined)}
        {side("after", after, ja.ok ? ja.value : undefined)}
      </div>
    );
  }
  return (
    <div className="min-w-0" data-testid="compare" data-mode={view}>
      {body}
    </div>
  );
}
