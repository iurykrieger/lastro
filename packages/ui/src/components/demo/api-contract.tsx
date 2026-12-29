// API contract demonstrations (P-compose-demonstrations-by-kind): the request as a header of method, path and response
// status, each marked when it changed between before and after, and a JSON body compared by path like Data.
import { cn } from "../../lib/utils";
import { apiDiff, type ApiCall } from "../../lib/compose";
import { Compare } from "./compare";
import { JsonDiff, JsonTree } from "./json-diff";
import { SideCaption } from "./stage";

type Words = (en: string, pt: string) => string;
export type ApiView = "diff" | "side" | "text";

function Part({ name, was, is, marked, mono = true }: { name: string; was?: string; is?: string; marked: boolean; mono?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs", mono && "font-mono", marked && "border-amber-500/60 bg-amber-500/10")} data-part={name} data-marked={marked}>
      {marked && was ? (
        <>
          <del className="text-red-700 dark:text-red-400">{was}</del>
          <span aria-hidden>→</span>
          <ins className="font-semibold text-emerald-700 no-underline dark:text-emerald-400">{is}</ins>
        </>
      ) : (
        <span className="font-semibold">{is ?? was}</span>
      )}
    </span>
  );
}

/** The header of one call, or of both compared. */
function Header({ b, a, marks }: { b?: ApiCall; a?: ApiCall; marks?: { method: boolean; path: boolean; status: boolean } }) {
  const m = marks ?? { method: false, path: false, status: false };
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="api-header">
      <Part name="method" was={b?.method} is={a?.method ?? b?.method} marked={m.method} />
      <Part name="path" was={b?.path} is={a?.path ?? b?.path} marked={m.path} />
      <span aria-hidden className="text-muted-foreground">
        →
      </span>
      <Part name="status" was={b?.status} is={a?.status ?? b?.status} marked={m.status} />
      {(a ?? b)?.type && <span className="text-xs text-muted-foreground">{(a ?? b)!.type}</span>}
    </div>
  );
}

const textSide = (t?: string) => (t === undefined ? undefined : { type: "text" as const, text: t });

/** An API contract demonstration in one view: Differences (header and body compared), Side by side, or Text. */
export function ApiCompare({ view, before, after, words = (en) => en }: { view: ApiView; before?: string; after?: string; words?: Words }) {
  const d = apiDiff(before, after);
  let body;
  if (view === "text") body = <Compare mode="unified" before={textSide(before)} after={textSide(after)} words={words} />;
  else if (view === "side") {
    const side = (of: "before" | "after", call?: ApiCall) => {
      let v: unknown;
      let json = false;
      try {
        v = call?.body ? JSON.parse(call.body) : undefined;
        json = v !== undefined;
      } catch {
        json = false;
      }
      return (
        <figure className="grid min-w-0 content-start gap-2" data-testid="compare-side" data-side={of === "after" ? words("After", "Depois") : words("Before", "Antes")}>
          <SideCaption side={of} words={words} />
          {call ? (
            <>
              <Header a={call} />
              {json ? <JsonTree value={v} /> : call.body && <pre className="overflow-x-auto rounded-md border bg-muted/40 p-3 font-mono text-xs">{call.body}</pre>}
            </>
          ) : (
            <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">{words("Nothing on this side.", "Nada deste lado.")}</p>
          )}
        </figure>
      );
    };
    body = (
      <div className="grid gap-3 md:grid-cols-2">
        {side("before", d.before)}
        {side("after", d.after)}
      </div>
    );
  } else
    body = (
      <div className="grid gap-2">
        <Header b={d.before} a={d.after} marks={d} />
        <div data-testid="api-body" data-mark={d.body}>
          {d.json ? (
            <JsonDiff before={d.json.before} after={d.json.after} words={words} />
          ) : (
            <Compare mode="unified" before={textSide(d.before?.body)} after={textSide(d.after?.body)} words={words} />
          )}
        </div>
      </div>
    );
  return (
    <div className="min-w-0" data-testid="compare" data-mode={view}>
      {body}
    </div>
  );
}
