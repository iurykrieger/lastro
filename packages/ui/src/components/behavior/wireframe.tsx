// Lastro Behavior picture: a layout wireframe composed from the kit's blocks, with what the intent adds, changes or removes marked.
import type { Mark, WireBlock } from "../../lib/behavior";
import { cn } from "../../lib/utils";

const STYLE: Record<Mark, string> = {
  add: "border-proved bg-proved-soft/60",
  change: "border-evidence bg-evidence-soft/60",
  remove: "border-fail border-dashed bg-fail-soft/50 line-through",
  same: "border-border bg-card",
};
const WORD: Record<Mark, string> = {
  add: "added",
  change: "changed",
  remove: "removed",
  same: "",
};
const ROW = new Set(["sidebar"]);

function Block({ b, all }: { b: WireBlock; all: WireBlock[] }) {
  const children = all.filter((c) => c.parent === b.id);
  const side = children.filter((c) => ROW.has(c.block));
  const rest = children.filter((c) => !ROW.has(c.block));
  return (
    <div className={cn("grid min-w-0 gap-1.5 rounded-md border-2 p-2 text-xs", STYLE[b.mark])} data-testid="wire-block" data-block={b.block} data-mark={b.mark}>
      <span className="flex items-center gap-1.5">
        <span className="rounded bg-muted px-1 font-mono text-[10px] text-muted-foreground no-underline">{b.block}</span>
        <span className="truncate">{b.label}</span>
        {b.mark !== "same" && <span className="ml-auto text-[10px] font-medium uppercase tracking-wide">{WORD[b.mark]}</span>}
      </span>
      {children.length > 0 && (
        <div className={cn("grid gap-1.5", side.length && "grid-cols-[8rem_minmax(0,1fr)]")}>
          {side.length > 0 && (
            <div className="grid content-start gap-1.5">
              {side.map((c) => (
                <Block key={c.id} b={c} all={all} />
              ))}
            </div>
          )}
          <div className="grid content-start gap-1.5">
            {rest.map((c) => (
              <Block key={c.id} b={c} all={all} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function Wireframe({ blocks }: { blocks: WireBlock[] }) {
  return (
    <figure className="grid gap-2" data-testid="wireframe">
      {blocks
        .filter((b) => !b.parent)
        .map((b) => (
          <Block key={b.id} b={b} all={blocks} />
        ))}
      <figcaption className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
        {(["add", "change", "remove"] as Mark[]).map((m) => (
          <span key={m} className="flex items-center gap-1">
            <span className={cn("inline-block size-3 rounded-sm border-2", STYLE[m])} aria-hidden /> {WORD[m]}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
