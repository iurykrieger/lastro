import { CircleDashed, Lock } from "lucide-react";
import { StageSteps, type StageCheck } from "@lastro/ui/components/stage-steps";
import { countedApprovals, isProposalApproved, pendingProposal, type Proposal } from "@lastro/sdk";
import { Person } from "@/components/bits";
import { counts, need } from "@/lib/review";
import type { stagesOf } from "@/lib/stages";
import { cn } from "@/lib/utils";

/**
 * The merge box: the proposal's stages as a vertical checklist (P-017), with what still blocks the approval as the
 * checks of In review, then the policy and who reviewed what.
 */
export function ReviewBox({ p, stages, onSelect }: { p: Proposal; stages: ReturnType<typeof stagesOf>; onSelect?: (stage: string) => void }) {
  const pending = pendingProposal(p);
  const c = counts(p);
  const approved = isProposalApproved(p);
  const openDecisions = p.decisions.filter((d) => d.chosen === undefined).length;
  const openThreads = p.threads.filter((t) => !t.resolved).length;
  const stale = p.useCases.filter((u) => u.stale && u.intents.some((i) => p.intents.find((x) => x.id === i)?.status !== "rejected")).length;
  const people = new Map<string, number>();
  for (const it of p.intents) for (const a of countedApprovals(p, it)) people.set(a, (people.get(a) ?? 0) + 1);

  // A wide card beside the header (P-020) that grows with its contents (P-021 D1): the status and the reviewers on
  // one line, the stages checklist, then the policy, what blocks it and the hash.
  const review: StageCheck[] = [
    {
      ok: c.settled === p.intents.length,
      text: `${c.settled} of ${p.intents.length} intents settled`,
      note: `${c.approved} approved · ${c.amended} amended · ${c.rejected} rejected · ${c.proposed} to review`,
    },
    { ok: openDecisions === 0, text: openDecisions ? `${openDecisions} decision${openDecisions > 1 ? "s" : ""} to answer` : "Every decision answered" },
    { ok: openThreads === 0, text: openThreads ? `${openThreads} open thread${openThreads > 1 ? "s" : ""}` : "No open threads" },
    { ok: stale === 0, text: stale ? `${stale} use case${stale > 1 ? "s" : ""} with a stale after` : "Every after is current" },
  ];

  return (
    <aside className="grid content-start gap-2 rounded-xl border bg-card px-4 py-3 text-sm" aria-label="Review status" data-testid="review-box">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={cn("flex items-center gap-2 font-semibold", approved ? "text-proved" : "text-foreground")}>
          {approved ? <Lock className="size-4" aria-hidden /> : <CircleDashed className="size-4 text-evidence" aria-hidden />}
          {approved ? "Approved: the intents are the brief" : pending.length ? `${pending.length} item${pending.length > 1 ? "s" : ""} block approval` : "Ready to approve"}
        </span>
        <span className="text-xs tabular-nums text-muted-foreground" data-testid="review-counts">
          {c.approved} approved · {c.amended} amended · {c.rejected} rejected · {c.proposed} to review
        </span>
        {people.size > 0 && (
          <span className="ml-auto flex flex-wrap items-center gap-2" aria-label="Reviewers">
            <span className="type-label uppercase tracking-wide">Reviewers</span>
            {[...people].map(([name, n]) => (
              <span key={name} className="flex items-center gap-1.5" title={`${name}: ${n} approved`}>
                <Person name={name} />
                <span>{name}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{n} approved</span>
              </span>
            ))}
          </span>
        )}
      </div>
      <StageSteps
        steps={stages.steps.map((st) => (st.id === "in-review" ? { ...st, detail: undefined, checks: review } : st))}
        back={stages.back}
        closed={stages.stage.closed}
        label={stages.label}
        onSelect={onSelect}
      />
      {stages.stage.closed && (
        <p className="text-xs text-muted-foreground" data-testid="stage-closed">
          Closed at {stages.steps.find((st) => st.state === "current")?.label}.
        </p>
      )}
      <p className="border-t pt-2 text-xs text-muted-foreground">
        Policy: <strong className="text-foreground">{need(p)}</strong> approval{need(p) > 1 ? "s" : ""} per intent; the submitter ({p.submittedBy}) {p.policy.submitterCanApprove ? "counts" : "does not count"} as a reviewer.{" "}
        Intents were written by the LLM; every person is a reviewer.
      </p>
      {(pending.length > 0 || approved) && (
        <div className="flex min-w-0 items-start gap-3">
          {pending.length > 0 && (
            <details className="min-w-0">
              <summary className="cursor-pointer text-xs font-medium uppercase tracking-wide text-muted-foreground">What blocks it</summary>
              <ul className="mt-2 grid max-h-64 gap-1 overflow-y-auto font-mono text-[11px] text-muted-foreground">
                {pending.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </details>
          )}
          {approved && (
            <p className="min-w-0 truncate font-mono text-[11px] text-muted-foreground" title={p.hash}>
              hash {p.hash}
            </p>
          )}
        </div>
      )}
    </aside>
  );
}
