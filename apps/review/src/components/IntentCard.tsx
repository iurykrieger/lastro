// The selected intent as one card (compose-demonstrations-by-kind, I-13 to I-16): its name, kinds and id; each
// feature it affects with the sentence it changes there, with a Differences, Before and After switch; its demonstrations in tabs; and in the
// footer its approvals and the review actions. Nothing is drawn below the card. The intent's description and the prose
// words it came from stay in the proposal (Amend edits the description; the Proofs tab marks the quote).
import { useState, type ReactNode } from "react";
import { ArrowRight, Check, MessageSquareWarning, Pencil, ShieldAlert, X } from "lucide-react";
import { affectsOf, countedApprovals, INTENT_KINDS, type ChangeKind, type FeatureChange, type IntentKind, type ProofEntry, type Proposal, type ProposalIntent } from "@lastro/sdk";
import { Badge } from "@lastro/ui/components/ui/badge";
import { Button } from "@lastro/ui/components/ui/button";
import { Textarea } from "@lastro/ui/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@lastro/ui/components/ui/toggle-group";
import { SENTENCE_MODES, sentenceShows, type SentenceMode } from "@lastro/ui/lib/compose";
import { ChangeBadge, IntentStatusBadge, Person } from "@/components/bits";
import { DescriptionDiff } from "@/components/FeatureChange";
import { KindChips } from "@/components/IntentKinds";
import { IdPill } from "@/components/Menu";
import { NewInRevision } from "@/components/Revisions";
import { Threads } from "@/components/Threads";
import { useWorkspace } from "@/lib/workspace";
import { approvalBatch, mayApprove, need, reviewOpen, settled, shortId } from "@/lib/review";
import type { Line } from "@/lib/sentences";
import { cn } from "@/lib/utils";
import { INTENT_KIND_LABEL } from "@/lib/kinds";
import { plural, t } from "@/lib/i18n";
import { ChatAnswers } from "@/components/ChatAnswers";
import { useTx } from "@/lib/translation";

type Mode = "idle" | "amend" | "reject" | "changes";

const SENTENCE_LABEL: Record<SentenceMode, string> = {
  diff: "Differences",
  before: "Before",
  after: "After",
};

/** One section of the card: the same inner spacing in every section, its title in the kit's label style. */
function Section({ title, id, actions, children, testId }: { title: string; id: string; actions?: ReactNode; children: ReactNode; testId: string }) {
  return (
    <section className="grid gap-3 px-5 py-4" aria-labelledby={id} data-testid={testId} data-card-section>
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={id} className="type-label flex-1 uppercase tracking-wide">
          {title}
        </h3>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** One feature the intent affects: how, its lines this intent changes, the same lines drawn as a diff, and its page. */
export interface FeatureEffect {
  c: FeatureChange;
  change: ChangeKind;
  lines: Line[];
  diff: ReactNode;
  path: string;
}

/** The feature's sentence the intent changes, in the switch's position. */
function Sentence({ change, lines, mode, diff }: FeatureEffect & { mode: SentenceMode }) {
  if (!lines.length) return <p className="text-sm text-muted-foreground">{t("No sentence of the feature changes with this intent.")}</p>;
  const shows = sentenceShows(mode, change);
  if (mode === "diff") return <>{diff}</>;
  const text = lines
    .filter((l) => (mode === "before" ? l.kind === "removed" && shows.before : l.kind === "added" && shows.after))
    .map((l) => l.text)
    .join(" ");
  return (
    <p className="measure type-body" data-testid="sentence-text" data-mode={mode}>
      {text ||
        (mode === "before"
          ? t("No sentence before: this intent adds it.")
          : t("No sentence after: this intent removes it."))}
    </p>
  );
}

/**
 * The selected intent, reviewed like a comment on a pull request: approve it, amend its wording and kinds, request
 * changes or reject it. Approving accepts the replacement of the proofs it lists.
 */
export function IntentCard({
  p,
  it,
  proofs,
  changes,
  demonstrations,
  next,
}: {
  p: Proposal;
  it: ProposalIntent;
  proofs: Map<string, ProofEntry>;
  /** Every feature the intent affects, the first one first. */
  changes: FeatureEffect[];
  /** The intent's demonstration tabs (none when it has no demonstration). */
  demonstrations: ReactNode;
  /** Where Next intent goes; none on the last intent. */
  next?: string;
}) {
  const { act, busy, reviewer } = useWorkspace();
  const tx = useTx();
  const [sentence, setSentence] = useState<SentenceMode>(SENTENCE_MODES[0]!);
  const [mode, setMode] = useState<Mode>("idle");
  const [description, setDescription] = useState(it.description);
  const [note, setNote] = useState("");
  const [kinds, setKinds] = useState<IntentKind[]>(it.kinds ?? []);
  const [dropped, setDropped] = useState<string[]>([]);
  const replaces = affectsOf(it).flatMap((a) => a.replaces);
  const kindsChanged = kinds.join() !== (it.kinds ?? []).join();
  const counted = countedApprovals(p, it);
  const open = reviewOpen(p);
  const mine = it.approvals.includes(reviewer);
  const approvable = open && it.status !== "rejected" && mayApprove(p, reviewer) && !mine;
  const done = settled(p, it);

  const close = () => {
    setMode("idle");
    setNote("");
  };

  return (
    <article
      className={cn("divide-y rounded-xl border bg-card", it.status === "rejected" && "opacity-75", !done && "border-l-4 border-l-evidence")}
      data-testid="intent-view"
      data-intent={it.id}
      aria-labelledby="intent-name"
    >
      <header className="relative grid gap-2 px-5 py-4" data-card-section>
        <IdPill id={shortId(it.id)} className="absolute right-4 top-4" />
        <h2 id="intent-name" className="type-heading pr-16">
          {tx(it.name)}
        </h2>
        <KindChips kinds={it.kinds} />
        <div className="flex flex-wrap items-center gap-2">
          <IntentStatusBadge status={it.status} />
          <NewInRevision p={p} id={it.id} />
          <span className="type-meta" data-testid="affects-count">
            {plural(changes.length, "Affects {n} feature", "Affects {n} features")}
          </span>
        </div>
      </header>

      <Section
        id="intent-sentence-title"
        testId="intent-sentence"
        title={changes.length > 1 ? t("What changes in each feature") : t("The feature's sentence")}
        actions={
          changes.some((x) => x.lines.length > 0) && (
            <ToggleGroup type="single" size="sm" variant="outline" value={sentence} onValueChange={(v) => v && setSentence(v as SentenceMode)} aria-label={t("Sentence view")} data-testid="sentence-switch">
              {SENTENCE_MODES.map((m) => (
                <ToggleGroupItem key={m} value={m} data-mode={m}>
                  {t(SENTENCE_LABEL[m])}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )
        }
      >
        {changes.map((x) => (
          <div key={x.c.feature} className="grid gap-2" data-testid="affected-feature" data-feature={x.c.feature}>
            <h4 className="flex flex-wrap items-center gap-2 text-sm font-medium">
              <a href={x.path} className="hover:underline" data-testid="affected-feature-link" title={x.c.feature}>
                {tx(x.c.name)}
              </a>
              <ChangeBadge change={x.change} />
            </h4>
            <Sentence {...x} mode={sentence} />
          </div>
        ))}
      </Section>

      <Section id="demonstrations-title" testId="demonstrations" title={t("Demonstrations")}>
        {demonstrations ?? <p className="text-sm text-muted-foreground">{t("No demonstration yet.")}</p>}
      </Section>

      <footer className="grid gap-3 px-5 py-4" data-testid="intent-footer" data-card-section>
        {it.previous && <CameBack p={p} it={it} />}
        {it.originalDescription && it.originalDescription !== it.description && (
          <p className="text-xs text-muted-foreground">
            <span className="font-medium">{t("Extracted as:")}</span> {it.originalDescription}
          </p>
        )}
        {replaces.length > 0 && (
          <div className="grid gap-2 rounded-md border border-fail/40 bg-fail-soft/40 p-3 text-sm" data-testid="replaces">
            <p className="flex items-center gap-1.5 font-medium text-fail">
              <ShieldAlert className="size-4" aria-hidden /> {t(replaces.length > 1 ? "Approving {id} replaces {n} existing proofs" : "Approving {id} replaces {n} existing proof", { id: shortId(it.id), n: replaces.length })}
            </p>
            {replaces.map((r) => {
              const pf = proofs.get(r.proof);
              return (
                <div key={r.proof} className="grid gap-0.5">
                  <span>
                    <span className="font-mono text-xs">{r.proof}</span> {pf ? <span className="font-medium">{tx(pf.name)}</span> : <span className="text-muted-foreground">{t("(not found in the features)")}</span>}
                  </span>
                  {pf && <span className="text-xs text-muted-foreground">{t("Guarantees today:")} {tx(pf.description)}</span>}
                  <span className="text-xs">{t("Why:")} {r.reason}</span>
                </div>
              );
            })}
          </div>
        )}

        <ChatAnswers p={p} on={it.id} />

        <div className="flex flex-wrap items-center gap-3">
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
          <div className="ml-auto flex flex-wrap items-center gap-2" data-testid="intent-actions">
            {open && mode === "idle" && (
              <>
                <Button size="sm" variant="outline" onClick={() => (setDescription(it.description), setKinds(it.kinds ?? []), setDropped([]), setMode("amend"))} disabled={busy || !reviewer}>
                  <Pencil aria-hidden /> {it.status === "rejected" ? t("Amend to restore") : t("Amend")}
                </Button>
                {it.status !== "rejected" && (
                  <Button size="sm" variant="outline" onClick={() => setMode("changes")} disabled={busy || !reviewer}>
                    <MessageSquareWarning aria-hidden /> {t("Request changes")}
                  </Button>
                )}
                {it.status !== "rejected" && (
                  <Button size="sm" variant="outline" className="text-fail hover:text-fail" onClick={() => setMode("reject")} disabled={busy || !reviewer}>
                    <X aria-hidden /> {t("Reject")}
                  </Button>
                )}
                {mine && it.status !== "rejected" ? (
                  <Badge variant="proved" className="h-8 px-3">
                    <Check className="size-3.5" aria-hidden /> {t("You approved")}
                  </Badge>
                ) : (
                  <Button
                    size="sm"
                    // One primary action per screen: the menu's "Approve n intents", when it is there.
                    variant={approvalBatch(p, reviewer).approve.length ? "outline" : "default"}
                    onClick={() => act(p.slug, { type: "approve", intent: it.id })}
                    disabled={busy || !approvable}
                    title={!reviewer ? t("Say who you are first") : !mayApprove(p, reviewer) ? t("Under this policy the submitter can amend but not approve") : undefined}
                  >
                    <Check aria-hidden /> {t("Approve")}
                  </Button>
                )}
              </>
            )}
            {next ? (
              <Button asChild size="sm" variant="ghost">
                <a href={next} data-testid="next-intent">
                  {t("Next intent")} <ArrowRight aria-hidden />
                </a>
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground">{t("The last intent")}</span>
            )}
          </div>
        </div>

        {mode === "amend" && (
          <form
            className="grid gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await act(p.slug, { type: "amend", intent: it.id, description, note: note || undefined, ...(kindsChanged ? { kinds } : {}), ...(dropped.length ? { drop: dropped } : {}) })) close();
            }}
          >
            <label className="text-xs font-medium" htmlFor={`${it.id}-amend`}>
              {t("New wording (your amendment counts as your approval; others review it again)")}
            </label>
            <Textarea id={`${it.id}-amend`} value={description} onChange={(e) => setDescription(e.target.value)} rows={4} />
            <fieldset className="grid gap-1" data-testid="amend-kinds">
              <legend className="text-xs font-medium">{t("Kinds (what the intent changes; they decide its required demonstrations)")}</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {INTENT_KINDS.map((k) => (
                  <label key={k} className="flex items-center gap-1.5 text-sm">
                    <input type="checkbox" data-kind={k} checked={kinds.includes(k)} onChange={(e) => setKinds(INTENT_KINDS.filter((x) => (x === k ? e.target.checked : kinds.includes(x))))} />
                    {t(INTENT_KIND_LABEL[k])}
                  </label>
                ))}
              </div>
            </fieldset>
            {changes.length > 1 && (
              <fieldset className="grid gap-1" data-testid="amend-features">
                <legend className="text-xs font-medium">{t("Features it affects (uncheck one to take the decision off it)")}</legend>
                {changes.map(({ c }) => (
                  <label key={c.feature} className="flex items-center gap-1.5 text-sm">
                    <input type="checkbox" data-feature={c.feature} checked={!dropped.includes(c.feature)} onChange={(e) => setDropped(e.target.checked ? dropped.filter((f) => f !== c.feature) : [...dropped, c.feature])} />
                    {tx(c.name)}
                  </label>
                ))}
              </fieldset>
            )}
            <Textarea aria-label={t("Why (optional)")} placeholder={t("Why (optional)")} value={note} onChange={(e) => setNote(e.target.value)} rows={1} />
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={close}>
                {t("Cancel")}
              </Button>
              <Button type="submit" size="sm" disabled={busy || !description.trim() || (description.trim() === it.description && !kindsChanged && !dropped.length) || dropped.length === changes.length || (kindsChanged && kinds.length === 0)}>
                {t("Save amendment")}
              </Button>
            </div>
          </form>
        )}

        {mode === "changes" && (
          <form
            className="grid gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await act(p.slug, { type: "comment", on: it.id, text: note })) close();
            }}
          >
            <label className="text-xs font-medium" htmlFor={`${it.id}-changes`}>
              {t("What should change? The thread blocks approval until it is resolved.")}
            </label>
            <Textarea id={`${it.id}-changes`} value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={close}>
                {t("Cancel")}
              </Button>
              <Button type="submit" size="sm" disabled={busy || !note.trim()}>
                {t("Request changes")}
              </Button>
            </div>
          </form>
        )}

        {mode === "reject" && (
          <form
            className="grid gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await act(p.slug, { type: "reject", intent: it.id, note })) close();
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

        <Threads p={p} on={it.id} />
      </footer>
    </article>
  );
}

/** An intent a re-extraction sent back to review after an approval: what was approved, and what changed since. */
function CameBack({ p, it }: { p: Proposal; it: ProposalIntent }) {
  const tx = useTx();
  const prev = it.previous!;
  const slugs = affectsOf(it).map((a) => p.features.find((c) => c.feature === a.feature)?.slug ?? a.feature);
  const then = prev.features ?? [prev.feature];
  const entered = slugs.filter((s) => !then.includes(s));
  const left = then.filter((s) => !slugs.includes(s));
  const moved = entered.length + left.length > 0;
  const single = then.length === 1 && slugs.length === 1;
  const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
  const who = prev.approvals.join(", ") || t("a reviewer");
  return (
    <div className="grid gap-1.5 rounded-md border border-evidence/40 bg-evidence-soft/40 p-3 text-sm" data-testid="previous">
      {norm(prev.description) === norm(it.description) && !moved ? (
        <p className="font-medium text-evidence">{t("Back for review because its views changed since {who} approved them. The text is the same.", { who })}</p>
      ) : norm(prev.description) === norm(it.description) && single ? (
        <p className="font-medium text-evidence">
          {t("Back for review only because it moved from feature {from} to {to}. The text is what {who} approved.", { from: prev.feature, to: slugs[0]!, who })}
        </p>
      ) : norm(prev.description) === norm(it.description) ? (
        <p className="font-medium text-evidence">{t("Back for review only because the features it affects changed. The text is what {who} approved.", { who })}</p>
      ) : (
        <>
          <p className="font-medium text-evidence">{t("Back for review: the text changed since {who} approved it.", { who })}</p>
          <DescriptionDiff before={tx(prev.description)} after={tx(it.description)} />
        </>
      )}
      {moved && !single && (
        <ul className="grid gap-0.5 text-xs" data-testid="previous-features">
          {entered.length > 0 && <li>{t("Now also affects: {names}", { names: entered.join(", ") })}</li>}
          {left.length > 0 && <li>{t("No longer affects: {names}", { names: left.join(", ") })}</li>}
        </ul>
      )}
    </div>
  );
}
