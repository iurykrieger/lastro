import { useState } from "react";
import { Check, Pencil, Quote, ShieldAlert, X } from "lucide-react";
import { countedApprovals, type ProofEntry, type Proposal, type ProposalIntent } from "@lastro/sdk";
import { Badge } from "@lastro/ui/components/ui/badge";
import { Button } from "@lastro/ui/components/ui/button";
import { Textarea } from "@lastro/ui/components/ui/textarea";
import { ChangeBadge, IntentStatusBadge, Person } from "@/components/bits";
import { BehaviorPanel, useBehavior } from "@/components/BehaviorPanel";
import { DescriptionDiff } from "@/components/UseCaseChange";
import { Highlighted, ProofRule } from "@/components/ProofRule";
import { Threads } from "@/components/Threads";
import { href } from "@/lib/router";
import { Evidence } from "@/components/Evidence";
import { useWorkspace } from "@/lib/workspace";
import { mayApprove, need, reviewOpen, settled, shortId } from "@/lib/review";
import { cn } from "@/lib/utils";
import { plural, t } from "@/lib/i18n";
import { useTx } from "@/lib/translation";

type Mode = "idle" | "amend" | "reject";

/**
 * One intent, reviewed like a comment on a pull request: approve it, amend its wording, or reject it.
 * Approving accepts the replacement of the proofs it lists.
 */
export function IntentCard({ p, it, proofs, pictures = true }: { p: Proposal; it: ProposalIntent; proofs: Map<string, ProofEntry>; pictures?: boolean }) {
  const tx = useTx();
  const { act, busy, reviewer, data } = useWorkspace();
  const [quote, setQuote] = useState<string>();
  const checks = p.proofs.filter((x) => x.intent === it.id);
  const [mode, setMode] = useState<Mode>("idle");
  const [description, setDescription] = useState(it.description);
  const [note, setNote] = useState("");
  const counted = countedApprovals(p, it);
  const open = reviewOpen(p);
  const mine = it.approvals.includes(reviewer);
  const approvable = open && it.status !== "rejected" && mayApprove(p, reviewer) && !mine;
  const done = settled(p, it);
  const behavior = useBehavior(p, it);
  const pictured = pictures && behavior.figures.length > 0;

  const close = () => {
    setMode("idle");
    setNote("");
  };

  return (
    <article
      id={pictures ? it.id : undefined}
      className={cn("scroll-mt-24 rounded-lg border bg-card p-4", it.status === "rejected" && "opacity-75", !done && "border-l-4 border-l-evidence")}
      data-testid="intent"
      data-intent={pictures ? it.id : undefined}
      data-sheet-intent={pictures ? undefined : it.id}
      aria-labelledby={`${it.id}-name${pictures ? "" : "-sheet"}`}
    >
      <header className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs text-muted-foreground">{shortId(it.id)}</span>
        <h4 id={`${it.id}-name${pictures ? "" : "-sheet"}`} className="font-semibold">
          {pictures ? (
            <a className="hover:underline" href={href(`proposals/${p.id}/changes?intent=${it.id}`)} title={t("Open beside the list")}>
              {tx(it.name)}
            </a>
          ) : (
            tx(it.name)
          )}
        </h4>
        <ChangeBadge change={it.change} />
        <Badge variant={it.provability === "formal" ? "proved" : it.provability === "empirical" ? "evidence" : "beyond"} title={it.beyondProofReason ?? undefined}>
          {t(it.provability)}
        </Badge>
        <span className="ml-auto flex items-center gap-2">
          <IntentStatusBadge status={it.status} />
        </span>
      </header>

      <div className={cn(pictured && "grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]")}>
        <div className="min-w-0">
          <p className={cn("mt-2 text-sm leading-relaxed", it.status === "rejected" && "line-through decoration-muted-foreground/60")} data-testid="intent-text">
            <Highlighted text={tx(it.description)} quote={quote} />
          </p>
          {it.originalDescription && it.originalDescription !== it.description && (
            <p className="mt-1 text-xs text-muted-foreground">
              <span className="font-medium">{t("Extracted as:")}</span> {it.originalDescription}
            </p>
          )}
          {it.reviewNote && <p className="mt-1 text-xs text-muted-foreground">{t("Note:")} {it.reviewNote}</p>}
          {it.previous && <CameBack p={p} it={it} />}

          {it.source.quote && (
            <blockquote className="mt-3 flex gap-2 border-l-2 border-brass/60 pl-3 text-xs text-muted-foreground">
              <Quote className="mt-0.5 size-3 shrink-0" aria-hidden />
              <span className="whitespace-pre-wrap">{it.source.quote}</span>
            </blockquote>
          )}

          {checks.length > 0 && (
            <section className="mt-3 grid gap-3" aria-label={`Proofs of ${shortId(it.id)}`} data-testid="intent-proofs">
              <p className="text-xs font-medium text-muted-foreground">
                Checked by {checks.length} proof{checks.length > 1 ? "s" : ""}. Hover or focus a condition to see the words it comes from.
              </p>
              {checks.map((pf) => (
                <ProofRule key={pf.id} proof={pf} model={data?.models[pf.model]} onQuote={setQuote} />
              ))}
            </section>
          )}

          {it.replaces.length > 0 && (
            <div className="mt-3 grid gap-2 rounded-md border border-fail/40 bg-fail-soft/40 p-3 text-sm" data-testid="replaces">
              <p className="flex items-center gap-1.5 font-medium text-fail">
                <ShieldAlert className="size-4" aria-hidden /> {t(it.replaces.length > 1 ? "Approving {id} replaces {n} existing proofs" : "Approving {id} replaces {n} existing proof", { id: shortId(it.id), n: it.replaces.length })}
              </p>
              {it.replaces.map((r) => {
                const pf = proofs.get(r.proof);
                return (
                  <div key={r.proof} className="grid gap-0.5">
                    <span>
                      <span className="font-mono text-xs">{r.proof}</span> {pf ? <span className="font-medium">{pf.name}</span> : <span className="text-muted-foreground">{t("(not found in the use cases)")}</span>}
                    </span>
                    {pf && <span className="text-xs text-muted-foreground">{t("Guarantees today:")} {pf.description}</span>}
                    <span className="text-xs">{t("Why:")} {r.reason}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {pictured && (
          <div className="mt-2 min-w-0">
            <BehaviorPanel p={p} it={it} behavior={{ ...behavior, pending: false }} />
          </div>
        )}
      </div>

      <Evidence p={p} it={it} />

      <footer className="mt-3 flex flex-wrap items-center gap-3 border-t pt-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground" data-testid="approvals">
          <div className="flex -space-x-1.5">
            {it.approvals.map((a) => (
              <Person key={a} name={a} muted={!counted.includes(a)} />
            ))}
          </div>
          <span>
            {it.status === "rejected" ? t("Rejected") : t(need(p) > 1 ? "{n} of {need} approvals" : "{n} of {need} approval", { n: counted.length, need: need(p) })}
            {it.approvals.length > counted.length && ` ${t("(the submitter's approval does not count)")}`}
          </span>
        </div>
        {open && mode === "idle" && (
          <div className="ml-auto flex flex-wrap gap-2">
            {mine && it.status !== "rejected" ? (
              <Badge variant="proved" className="h-8 px-3">
                <Check className="size-3.5" aria-hidden /> {t("You approved")}
              </Badge>
            ) : (
              <Button
                size="sm"
                onClick={() => act(p.id, { type: "approve", intent: it.id })}
                disabled={busy || !approvable}
                title={!reviewer ? t("Say who you are first") : !mayApprove(p, reviewer) ? t("Under this policy the submitter can amend but not approve") : undefined}
              >
                <Check aria-hidden /> {t("Approve")}
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => (setDescription(it.description), setMode("amend"))} disabled={busy || !reviewer}>
              <Pencil aria-hidden /> {it.status === "rejected" ? t("Amend to restore") : t("Amend")}
            </Button>
            {it.status !== "rejected" && (
              <Button size="sm" variant="outline" className="text-fail hover:text-fail" onClick={() => setMode("reject")} disabled={busy || !reviewer}>
                <X aria-hidden /> {t("Reject")}
              </Button>
            )}
          </div>
        )}
      </footer>

      {mode === "amend" && (
        <form
          className="mt-3 grid gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await act(p.id, { type: "amend", intent: it.id, description, note: note || undefined })) close();
          }}
        >
          <label className="text-xs font-medium" htmlFor={`${it.id}-amend`}>
            {t("New wording (your amendment counts as your approval; others review it again)")}
          </label>
          <Textarea id={`${it.id}-amend`} value={description} onChange={(e) => setDescription(e.target.value)} rows={4} />
          <Textarea aria-label={t("Why (optional)")} placeholder={t("Why (optional)")} value={note} onChange={(e) => setNote(e.target.value)} rows={1} />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={close}>
              {t("Cancel")}
            </Button>
            <Button type="submit" size="sm" disabled={busy || !description.trim() || description.trim() === it.description}>
              {t("Save amendment")}
            </Button>
          </div>
        </form>
      )}

      {mode === "reject" && (
        <form
          className="mt-3 grid gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await act(p.id, { type: "reject", intent: it.id, note })) close();
          }}
        >
          <label className="text-xs font-medium" htmlFor={`${it.id}-reject`}>
            {t("Why should this not be built?")}
          </label>
          <Textarea id={`${it.id}-reject`} value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={close}>
              {t("Cancel")}
            </Button>
            <Button type="submit" size="sm" variant="destructive" disabled={busy || !note.trim()}>
              {t("Reject intent")}
            </Button>
          </div>
        </form>
      )}

      <div className="mt-2">
        <Threads p={p} on={it.id} />
      </div>
    </article>
  );
}

/** An intent a re-extraction sent back to review after an approval: what was approved, and what changed since. */
function CameBack({ p, it }: { p: Proposal; it: ProposalIntent }) {
  const tx = useTx();
  const prev = it.previous!;
  const slug = p.useCases.find((c) => c.useCase === it.useCase)?.slug ?? it.useCase;
  const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
  const who = prev.approvals.join(", ") || t("a reviewer");
  return (
    <div className="mt-3 grid gap-1.5 rounded-md border border-evidence/40 bg-evidence-soft/40 p-3 text-sm" data-testid="previous">
      {norm(prev.description) === norm(it.description) && prev.useCase === slug ? (
        <p className="font-medium text-evidence">{t("Back for review because its views changed since {who} approved them. The text is the same.", { who })}</p>
      ) : norm(prev.description) === norm(it.description) ? (
        <p className="font-medium text-evidence">
          {t("Back for review only because it moved from use case {from} to {to}. The text is what {who} approved.", { from: prev.useCase, to: slug, who })}
        </p>
      ) : (
        <>
          <p className="font-medium text-evidence">{t("Back for review: the text changed since {who} approved it.", { who })}</p>
          <DescriptionDiff before={tx(prev.description)} after={tx(it.description)} />
        </>
      )}
    </div>
  );
}
