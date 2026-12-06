import { MessageSquare } from "lucide-react";
import { pendingProposal } from "@lastro/sdk";
import { Empty, ProposalStatusBadge } from "@/components/bits";
import { counts, waitsFor } from "@/lib/review";
import { href } from "@/lib/router";
import { useWorkspace } from "@/lib/workspace";
import { cn } from "@/lib/utils";

/** One row of the list: stacked below 768 px, the proposal's facts as columns from there (P-015). */
const ROW = "px-4 md:grid-cols-[4.5rem_minmax(0,1fr)_7rem_7.5rem_5.5rem_6rem_7rem_10rem] md:items-center md:gap-x-4";

/** A number column: right-aligned with tabular figures; below 768 px it carries its own label. */
function Cell({ label, children, ...rest }: { label: string; children: React.ReactNode; "data-testid"?: string }) {
  return (
    <span role="cell" className="type-body tabular-nums md:text-right" data-count {...rest}>
      {children}
      <span className="md:hidden"> {label}</span>
    </span>
  );
}

export function ProposalsPage() {
  const { data, reviewer } = useWorkspace();
  const proposals = [...(data?.proposals ?? [])].reverse();
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="type-title">Proposals</h1>
        <p className="measure type-body text-muted-foreground">Every change starts as prose. Lastro reads it into intents, and you review the intents instead of the code.</p>
      </div>
      {!proposals.length && (
        <Empty>
          No proposals in <code className="font-mono">{data?.dir}</code> yet. Run <code className="font-mono">lastro propose &lt;prose-file&gt;</code> to start one.
        </Empty>
      )}
      {proposals.length > 0 && (
        <div className="rounded-xl border bg-card" role="table" aria-label="Proposals" data-testid="proposals-table">
          <div role="row" className={cn(ROW, "hidden border-b py-2 type-label md:grid")}>
            <span role="columnheader">Id</span>
            <span role="columnheader">Proposal</span>
            <span role="columnheader">Status</span>
            <span role="columnheader" className="text-right">Intents settled</span>
            <span role="columnheader" className="text-right">Use cases</span>
            <span role="columnheader" className="text-right">Open threads</span>
            <span role="columnheader">Submitted by</span>
            <span role="columnheader">Last proof run</span>
          </div>
          <ul className="grid divide-y" role="rowgroup">
            {proposals.map((p) => {
              const c = counts(p);
              const mine = p.intents.filter((i) => waitsFor(p, i, reviewer)).length;
              const pending = pendingProposal(p).length;
              const threads = p.threads.filter((t) => !t.resolved).length;
              const runs = data?.runs?.[p.id] ?? [];
              const last = runs[runs.length - 1];
              return (
                <li key={p.id} data-testid="proposal-row" role="row">
                  <a href={href(`proposals/${p.id}`)} className={cn(ROW, "grid gap-1 py-3 hover:bg-accent/50 md:gap-y-0")}>
                    <span role="cell" className="type-id text-muted-foreground">
                      {p.id}
                    </span>
                    <span role="cell" className="grid min-w-0 gap-0.5">
                      <span className="type-name flex flex-wrap items-center gap-2">
                        {p.name}
                        {mine > 0 && <span className="rounded-full bg-evidence-soft px-2 py-0.5 text-xs font-medium tabular-nums text-evidence">{mine} waiting for you</span>}
                      </span>
                      <span className="line-clamp-2 type-meta md:line-clamp-1">{p.description}</span>
                    </span>
                    <span role="cell">
                      <ProposalStatusBadge status={p.status} />
                    </span>
                    <Cell label="intents settled" data-testid="cell-intents">
                      {c.settled}/{p.intents.length}
                      {pending > 0 && <span className="ml-1 text-evidence">({pending} blocking)</span>}
                    </Cell>
                    <Cell label="use cases touched">{p.useCases.length}</Cell>
                    <Cell label="open threads">
                      <span className="inline-flex items-center gap-1">
                        {threads > 0 && <MessageSquare className="size-3" aria-hidden />} {threads}
                      </span>
                    </Cell>
                    <span role="cell" className="type-meta">
                      <span className="md:hidden">submitted by </span>
                      {p.submittedBy}
                    </span>
                    <span role="cell" className="type-meta tabular-nums">
                      {last ? (
                        <time dateTime={last.at} title={last.at}>
                          <span className="md:hidden">last proof run </span>
                          {new Date(last.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                        </time>
                      ) : (
                        <span className="hidden md:inline">never proved</span>
                      )}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
