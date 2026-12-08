import { CircleDashed, Lock } from "lucide-react";
import { StageSteps, type StageCheck } from "@lastro/ui/components/stage-steps";
import { countedApprovals, isProposalApproved, localizeMessage, pendingProposal, type Proposal } from "@lastro/sdk";
import { Person } from "@/components/bits";
import { counts, need } from "@/lib/review";
import type { stagesOf } from "@/lib/stages";
import { cn } from "@/lib/utils";
import { plural, t, textLanguage } from "@/lib/i18n";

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

  const review: StageCheck[] = [
    {
      ok: c.settled === p.intents.length,
      text: t("{settled} of {total} intents settled", { settled: c.settled, total: p.intents.length }),
      note: t("{approved} approved · {amended} amended · {rejected} rejected · {proposed} to review", { approved: c.approved, amended: c.amended, rejected: c.rejected, proposed: c.proposed }),
    },
    { ok: openDecisions === 0, text: openDecisions ? plural(openDecisions, "{n} decision to answer", "{n} decisions to answer") : t("Every decision answered") },
    { ok: openThreads === 0, text: openThreads ? plural(openThreads, "{n} open thread", "{n} open threads") : t("No open threads") },
    { ok: stale === 0, text: stale ? plural(stale, "{n} use case with a stale after", "{n} use cases with a stale after") : t("Every after is current") },
  ];

  return (
    <aside className="grid gap-4 rounded-xl border bg-card p-4 text-sm" aria-label={t("Review status")} data-testid="review-box">
      <div className={cn("flex items-center gap-2 font-semibold", approved ? "text-proved" : "text-foreground")}>
        {approved ? <Lock className="size-4" aria-hidden /> : <CircleDashed className="size-4 text-evidence" aria-hidden />}
        {approved ? t("Approved: the intents are the brief") : pending.length ? plural(pending.length, "{n} item blocks approval", "{n} items block approval") : t("Ready to approve")}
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
      <div className="grid gap-1 border-t pt-3 text-xs text-muted-foreground">
        <span>
          {t(
            need(p) > 1
              ? p.policy.submitterCanApprove
                ? "Policy: {n} approvals per intent; the submitter ({name}) counts as a reviewer."
                : "Policy: {n} approvals per intent; the submitter ({name}) does not count as a reviewer."
              : p.policy.submitterCanApprove
                ? "Policy: {n} approval per intent; the submitter ({name}) counts as a reviewer."
                : "Policy: {n} approval per intent; the submitter ({name}) does not count as a reviewer.",
            { n: need(p), name: p.submittedBy },
          )}
        </span>
        <span>{t("Intents were written by the LLM; every person is a reviewer.")}</span>
      </div>
      {people.size > 0 && (
        <div className="grid gap-2 border-t pt-3">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("Reviewers")}</span>
          {[...people].map(([name, n]) => (
            <div key={name} className="flex items-center gap-2">
              <Person name={name} />
              <span className="flex-1">{name}</span>
              <span className="text-xs text-muted-foreground">{t("{n} approved", { n })}</span>
            </div>
          ))}
        </div>
      )}
      {(p.readInTranslation?.length ?? 0) > 0 && (
        <div className="grid gap-1 border-t pt-3 text-xs text-muted-foreground" data-testid="read-in-translation">
          <span className="font-medium uppercase tracking-wide">{t("Read in translation")}</span>
          {p.readInTranslation!.map((r) => (
            <span key={`${r.by}:${r.from}:${r.to}`}>{t("{name} reviewed it in a machine translation from {from} into {to}", { name: r.by, from: r.from, to: r.to })}</span>
          ))}
        </div>
      )}
      {pending.length > 0 && (
        <details className="border-t pt-3">
          <summary className="cursor-pointer text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("What blocks it")}</summary>
          <ul className="mt-2 grid max-h-64 gap-1 overflow-y-auto font-mono text-[11px] text-muted-foreground">
            {pending.map((x) => (
              <li key={x}>{localizeMessage(textLanguage(), x)}</li>
            ))}
          </ul>
        </details>
      )}
      {approved && <p className="break-all border-t pt-3 font-mono text-[11px] text-muted-foreground">{t("hash")} {p.hash}</p>}
    </aside>
  );
}
