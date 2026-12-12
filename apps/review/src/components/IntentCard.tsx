import { useState } from "react";
import { Check, MessageSquareWarning, Pencil, Quote, ShieldAlert, X } from "lucide-react";
import { countedApprovals, INTENT_KINDS, type IntentKind, type ProofEntry, type Proposal, type ProposalIntent } from "@lastro/sdk";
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
import { useT } from "@/lib/i18n";
import { mayApprove, need, reviewOpen, settled, shortId } from "@/lib/review";
import { cn } from "@/lib/utils";
import { INTENT_KIND_LABEL } from "@/lib/kinds";

type Mode = "idle" | "amend" | "reject" | "changes";

/**
 * One intent, reviewed like a comment on a pull request: approve it, amend its wording, or reject it.
 * Approving accepts the replacement of the proofs it lists.
 */
export function IntentCard({
  p,
  it,
  proofs,
  pictures = true,
  inline = true,
  selected = false,
  bare = false,
}: {
  p: Proposal;
  it: ProposalIntent;
  proofs: Map<string, ProofEntry>;
  /** The card in the list (true) or in the selected intent's panel (false). */
  pictures?: boolean;
  /** Draws the Behavior pictures and the evidence inside the card; off when the detail column beside the list shows them. */
  inline?: boolean;
  selected?: boolean;
  /** In the Changes tab (P-024): no proofs and no evidence (they live in the Proofs tab), and Request changes beside Reject. */
  bare?: boolean;
}) {
  const { act, busy, reviewer, data } = useWorkspace();
  const t = useT();
  const [quote, setQuote] = useState<string>();
  const checks = p.proofs.filter((x) => x.intent === it.id);
  const [mode, setMode] = useState<Mode>("idle");
  const [description, setDescription] = useState(it.description);
  const [note, setNote] = useState("");
  const [kinds, setKinds] = useState<IntentKind[]>(it.kinds ?? []);
  const kindsChanged = kinds.join() !== (it.kinds ?? []).join();
  const counted = countedApprovals(p, it);
  const open = reviewOpen(p);
  const mine = it.approvals.includes(reviewer);
  const approvable = open && it.status !== "rejected" && mayApprove(p, reviewer) && !mine;
  const done = settled(p, it);
  const behavior = useBehavior(p, it);
  const pictured = pictures && inline && behavior.figures.length > 0;

  const close = () => {
    setMode("idle");
    setNote("");
  };

  return (
    <article
      id={pictures ? it.id : undefined}
      className={cn("scroll-mt-24 rounded-lg border bg-card p-4", it.status === "rejected" && "opacity-75", !done && "border-l-4 border-l-evidence", selected && "ring-2 ring-ring/60")}
      aria-current={selected ? "true" : undefined}
      data-testid="intent"
      data-intent={pictures ? it.id : undefined}
      data-sheet-intent={pictures ? undefined : it.id}
      aria-labelledby={`${it.id}-name${pictures ? "" : "-sheet"}`}
    >
      <header className="flex flex-wrap items-center gap-2">
        <span className="type-id text-muted-foreground">{shortId(it.id)}</span>
        <h4 id={`${it.id}-name${pictures ? "" : "-sheet"}`} className="type-name">
          {pictures ? (
            <a className="hover:underline" href={href(`proposals/${p.id}/features/${it.id}`)} title="Open the intent">
              {it.name}
            </a>
          ) : (
            it.name
          )}
        </h4>
        <ChangeBadge change={it.change} />
        <Badge variant={it.provability === "formal" ? "proved" : it.provability === "empirical" ? "evidence" : "beyond"} title={it.beyondProofReason ?? undefined}>
          {it.provability}
        </Badge>
        <span className="ml-auto flex items-center gap-2">
          <IntentStatusBadge status={it.status} />
        </span>
      </header>

      <div className={cn(pictured && "grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]")}>
        <div className="min-w-0">
          <p className={cn("measure mt-2 type-body", it.status === "rejected" && "line-through decoration-muted-foreground/60")} data-testid="intent-text">
            <Highlighted text={it.description} quote={quote} />
          </p>
          {it.originalDescription && it.originalDescription !== it.description && (
            <p className="mt-1 text-xs text-muted-foreground">
              <span className="font-medium">Extracted as:</span> {it.originalDescription}
            </p>
          )}
          {it.reviewNote && <p className="mt-1 text-xs text-muted-foreground">Note: {it.reviewNote}</p>}
          {it.previous && <CameBack p={p} it={it} />}

          {it.source.quote && (
            <blockquote className="measure mt-3 flex gap-2 border-l-2 border-brass/60 pl-3 text-xs text-muted-foreground">
              <Quote className="mt-0.5 size-3 shrink-0" aria-hidden />
              <span className="whitespace-pre-wrap">{it.source.quote}</span>
            </blockquote>
          )}

          {!bare && checks.length > 0 && (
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
                <ShieldAlert className="size-4" aria-hidden /> Approving {shortId(it.id)} replaces {it.replaces.length} existing proof{it.replaces.length > 1 ? "s" : ""}
              </p>
              {it.replaces.map((r) => {
                const pf = proofs.get(r.proof);
                return (
                  <div key={r.proof} className="grid gap-0.5">
                    <span>
                      <span className="font-mono text-xs">{r.proof}</span> {pf ? <span className="font-medium">{pf.name}</span> : <span className="text-muted-foreground">(not found in the features)</span>}
                    </span>
                    {pf && <span className="text-xs text-muted-foreground">Guarantees today: {pf.description}</span>}
                    <span className="text-xs">Why: {r.reason}</span>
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

      {inline && !bare && <Evidence p={p} it={it} />}

      <footer className="mt-3 flex flex-wrap items-center gap-3 border-t pt-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground" data-testid="approvals">
          <div className="flex -space-x-1.5">
            {it.approvals.map((a) => (
              <Person key={a} name={a} muted={!counted.includes(a)} />
            ))}
          </div>
          <span>
            {it.status === "rejected" ? "Rejected" : `${counted.length} of ${need(p)} approval${need(p) > 1 ? "s" : ""}`}
            {it.approvals.length > counted.length && " (the submitter's approval does not count)"}
          </span>
        </div>
        {open && mode === "idle" && (
          <div className="ml-auto flex flex-wrap gap-2">
            {mine && it.status !== "rejected" ? (
              <Badge variant="proved" className="h-8 px-3">
                <Check className="size-3.5" aria-hidden /> You approved
              </Badge>
            ) : (
              <Button
                size="sm"
                onClick={() => act(p.id, { type: "approve", intent: it.id })}
                disabled={busy || !approvable}
                title={!reviewer ? "Say who you are first" : !mayApprove(p, reviewer) ? "Under this policy the submitter can amend but not approve" : undefined}
              >
                <Check aria-hidden /> Approve
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => (setDescription(it.description), setKinds(it.kinds ?? []), setMode("amend"))} disabled={busy || !reviewer}>
              <Pencil aria-hidden /> {it.status === "rejected" ? "Amend to restore" : "Amend"}
            </Button>
            {bare && it.status !== "rejected" && (
              <Button size="sm" variant="outline" onClick={() => setMode("changes")} disabled={busy || !reviewer}>
                <MessageSquareWarning aria-hidden /> {t("Request changes", "Pedir mudanças")}
              </Button>
            )}
            {it.status !== "rejected" && (
              <Button size="sm" variant="outline" className="text-fail hover:text-fail" onClick={() => setMode("reject")} disabled={busy || !reviewer}>
                <X aria-hidden /> Reject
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
            if (await act(p.id, { type: "amend", intent: it.id, description, note: note || undefined, ...(kindsChanged ? { kinds } : {}) })) close();
          }}
        >
          <label className="text-xs font-medium" htmlFor={`${it.id}-amend`}>
            New wording (your amendment counts as your approval; others review it again)
          </label>
          <Textarea id={`${it.id}-amend`} value={description} onChange={(e) => setDescription(e.target.value)} rows={4} />
          <fieldset className="grid gap-1" data-testid="amend-kinds">
            <legend className="text-xs font-medium">{t("Kinds (what the intent changes; they decide its required demonstrations)", "Kinds (o que a intent muda; decidem as demonstrações obrigatórias)")}</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {INTENT_KINDS.map((k) => (
                <label key={k} className="flex items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    data-kind={k}
                    checked={kinds.includes(k)}
                    onChange={(e) => setKinds(INTENT_KINDS.filter((x) => (x === k ? e.target.checked : kinds.includes(x))))}
                  />
                  {t(...INTENT_KIND_LABEL[k])}
                </label>
              ))}
            </div>
          </fieldset>
          <Textarea aria-label="Why (optional)" placeholder="Why (optional)" value={note} onChange={(e) => setNote(e.target.value)} rows={1} />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={busy || !description.trim() || (description.trim() === it.description && !kindsChanged) || (kindsChanged && kinds.length === 0)}>
              Save amendment
            </Button>
          </div>
        </form>
      )}

      {mode === "changes" && (
        <form
          className="mt-3 grid gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await act(p.id, { type: "comment", on: it.id, text: note })) close();
          }}
        >
          <label className="text-xs font-medium" htmlFor={`${it.id}-changes`}>
            {t("What should change? The thread blocks approval until it is resolved.", "O que deve mudar? A thread bloqueia a aprovação até ser resolvida.")}
          </label>
          <Textarea id={`${it.id}-changes`} value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={close}>
              {t("Cancel", "Cancelar")}
            </Button>
            <Button type="submit" size="sm" disabled={busy || !note.trim()}>
              {t("Request changes", "Pedir mudanças")}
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
            Why should this not be built?
          </label>
          <Textarea id={`${it.id}-reject`} value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" size="sm" variant="destructive" disabled={busy || !note.trim()}>
              Reject intent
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
  const prev = it.previous!;
  const slug = p.useCases.find((c) => c.useCase === it.useCase)?.slug ?? it.useCase;
  const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
  const who = prev.approvals.join(", ") || "a reviewer";
  return (
    <div className="mt-3 grid gap-1.5 rounded-md border border-evidence/40 bg-evidence-soft/40 p-3 text-sm" data-testid="previous">
      {norm(prev.description) === norm(it.description) && prev.useCase === slug ? (
        <p className="font-medium text-evidence">Back for review because its views changed since {who} approved them. The text is the same.</p>
      ) : norm(prev.description) === norm(it.description) ? (
        <p className="font-medium text-evidence">
          Back for review only because it moved from feature <code>{prev.useCase}</code> to <code>{slug}</code>. The text is what {who} approved.
        </p>
      ) : (
        <>
          <p className="font-medium text-evidence">Back for review: the text changed since {who} approved it.</p>
          <DescriptionDiff before={prev.description} after={it.description} />
        </>
      )}
    </div>
  );
}
