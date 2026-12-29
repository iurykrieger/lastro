import { CircleDashed, Lock } from "lucide-react";
import { StageSteps, type StageCheck } from "@lastro/ui/components/stage-steps";
import { countedApprovals, isProposalApproved, localizeMessage, pendingProposal, type Proposal } from "@lastro/sdk";
import { Separator } from "@lastro/ui/components/ui/separator";
import { Person } from "@/components/bits";
import { WakeLine } from "@/components/WakeLine";
import { counts, need } from "@/lib/review";
import type { stagesOf } from "@/lib/stages";
import { cn } from "@/lib/utils";
import { plural, t, textLanguage, words } from "@/lib/i18n";

/**
 * The merge box, now the top of the Conversation's sidebar: who reviewed what, the policy and what still blocks the
 * approval, then the proposal's stages as a vertical checklist (P-017) with the review's checks in In review.
 */
export function ReviewBox({ p, stages, onSelect }: { p: Proposal; stages: ReturnType<typeof stagesOf>; onSelect?: (stage: string) => void }) {
  const pending = pendingProposal(p);
  const c = counts(p);
  const approved = isProposalApproved(p);
  const openDecisions = p.decisions.filter((d) => d.chosen === undefined).length;
  const openThreads = p.threads.filter((t) => !t.resolved).length;
  const stale = p.features.filter((u) => u.stale && u.intents.some((i) => p.intents.find((x) => x.id === i)?.status !== "rejected")).length;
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
    { ok: stale === 0, text: stale ? plural(stale, "{n} feature with a stale after", "{n} features with a stale after") : t("Every after is current") },
  ];

  // The sidebar's first two sections (P-conversation I-09, I-10): Reviewers (the review's status, who approved,
  // the policy and what blocks it) and Stage (the vertical stage list, In review holding the review's checks).
  return (
    <div className="grid gap-4 text-sm" aria-label={t("Review status")} data-testid="review-box">
      <section className="grid gap-2" data-testid="sidebar-section" data-section="reviewers" aria-labelledby="sidebar-reviewers">
        <h2 id="sidebar-reviewers" className="type-label uppercase tracking-wide">
          {t("Reviewers")}
        </h2>
        <span className={cn("flex items-center gap-2 font-semibold", approved ? "text-proved" : "text-foreground")} data-testid="review-status">
          {approved ? <Lock className="size-4" aria-hidden /> : <CircleDashed className="size-4 text-evidence" aria-hidden />}
          {approved ? t("Approved: the intents are the brief") : pending.length ? plural(pending.length, "{n} item blocks approval", "{n} items block approval") : t("Ready to approve")}
        </span>
        <span className="text-xs tabular-nums text-muted-foreground" data-testid="review-counts">
          {t("{approved} approved · {amended} amended · {rejected} rejected · {proposed} to review", { approved: c.approved, amended: c.amended, rejected: c.rejected, proposed: c.proposed })}
        </span>
        <WakeLine p={p} />
        {people.size > 0 ? (
          <ul className="grid gap-1.5" aria-label={t("Reviewers")} data-testid="reviewers">
            {[...people].map(([name, n]) => (
              <li key={name} className="flex items-center gap-2" title={`${name}: ${t("{n} approved", { n })}`}>
                <Person name={name} />
                <span className="min-w-0 flex-1 truncate">{name}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{t("{n} approved", { n })}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">{t("No approvals yet.")}</p>
        )}
        <p className="text-xs text-muted-foreground">
          {t(
            need(p) > 1
              ? p.policy.submitterCanApprove
                ? "Policy: {n} approvals per intent; the submitter ({name}) counts as a reviewer."
                : "Policy: {n} approvals per intent; the submitter ({name}) does not count as a reviewer."
              : p.policy.submitterCanApprove
                ? "Policy: {n} approval per intent; the submitter ({name}) counts as a reviewer."
                : "Policy: {n} approval per intent; the submitter ({name}) does not count as a reviewer.",
            { n: need(p), name: p.submittedBy },
          )}{" "}
          {t("Intents were written by the LLM; every person is a reviewer.")}
        </p>
        {(p.readInTranslation?.length ?? 0) > 0 && (
          <div className="grid gap-1 text-xs text-muted-foreground" data-testid="read-in-translation">
            <span className="font-medium uppercase tracking-wide">{t("Read in translation")}</span>
            {p.readInTranslation!.map((r) => (
              <span key={`${r.by}:${r.from}:${r.to}`}>{t("{name} reviewed it in a machine translation from {from} into {to}", { name: r.by, from: r.from, to: r.to })}</span>
            ))}
          </div>
        )}
        {pending.length > 0 && (
          <details className="min-w-0">
            <summary className="cursor-pointer text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("What blocks it")}</summary>
            <ul className="mt-2 grid max-h-64 gap-1 overflow-y-auto font-mono text-[11px] text-muted-foreground">
              {pending.map((x) => (
                <li key={x}>{localizeMessage(textLanguage(), x)}</li>
              ))}
            </ul>
          </details>
        )}
        {approved && (
          <p className="min-w-0 truncate font-mono text-[11px] text-muted-foreground" title={p.hash}>
            {t("hash")} {p.hash}
          </p>
        )}
      </section>
      <Separator data-testid="sidebar-divider" />
      <section className="grid gap-2" data-testid="sidebar-section" data-section="stage" aria-labelledby="sidebar-stage">
        <h2 id="sidebar-stage" className="type-label uppercase tracking-wide">
          {t("Stage")}
        </h2>
        <div data-testid="sidebar-stage">
          <StageSteps
            steps={stages.steps.map((st) => (st.id === "in-review" ? { ...st, detail: undefined, checks: review } : st))}
            back={stages.back}
            closed={stages.stage.closed}
            label={stages.label}
            onSelect={onSelect}
            words={words}
          />
        </div>
        {stages.stage.closed && (
          <p className="text-xs text-muted-foreground" data-testid="stage-closed">
            {t("Closed at {stage}.", { stage: stages.steps.find((st) => st.state === "current")?.label ?? "" })}
          </p>
        )}
      </section>
    </div>
  );
}
