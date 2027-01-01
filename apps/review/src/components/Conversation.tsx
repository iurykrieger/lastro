// The Conversation tab as a GitHub pull request's (conversation-like-a-pull-request): one timeline on the left,
// every item at one width and joined by a line, each saying who and when; a sticky sidebar on the right with the
// reviewers, the stage, the kinds, the features and the implementation. Both sit together, centered up to 80rem.
import { useMemo, useState, type ReactNode } from "react";
import { Bot, Braces, ChevronDown, ChevronUp, FlaskConical, GitCommitVertical, ListChecks, MessageSquarePlus, Play, ShieldCheck, Sparkles } from "lucide-react";
import type { IntentKind, Proposal } from "@lastro/sdk";
import { StageMarker, stepLook } from "@lastro/ui/components/stage-steps";
import { Button } from "@lastro/ui/components/ui/button";
import { Separator } from "@lastro/ui/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@lastro/ui/components/ui/sheet";
import type { HandoffTurn, ProofRunRecord } from "@/lib/api-types";
import { ChangeBadge, Person } from "@/components/bits";
import { featurePath } from "@/components/ChangesTab";
import { DecisionLine } from "@/components/Decision";
import { KindChips } from "@/components/IntentKinds";
import { Markdown } from "@/components/Markdown";
import { IdPill } from "@/components/Menu";
import { PullRequests } from "@/components/PullRequests";
import { ReviewBox } from "@/components/ReviewBox";
import { CommentBox, CommentCard } from "@/components/Threads";
import { extractionDelta, firstSection, reviewActions, type ExtractedIntent, type PersonActions } from "@/lib/conversation";
import { shortId } from "@/lib/review";
import { href } from "@/lib/router";
import { stagesOf, stageTarget } from "@/lib/stages";
import { stepTitle } from "@/lib/transcript";
import { useTx } from "@/lib/translation";
import { useWorkspace } from "@/lib/workspace";
import { cn } from "@/lib/utils";
import { plural, t } from "@/lib/i18n";

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : undefined);

/** One item of the timeline: its marker on the line, then its body at the timeline's full width. */
function Item({ kind, icon, children, className, ...rest }: { kind: string; icon: ReactNode; children: ReactNode; className?: string } & Record<`data-${string}`, string | undefined>) {
  return (
    <li className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-3" data-testid="timeline-item" data-kind={kind} {...rest}>
      <span className="relative z-10 grid size-8 place-items-center rounded-full border bg-background text-muted-foreground [&_svg]:size-4">{icon}</span>
      <div className={cn("min-w-0", className)} data-testid="item-body">
        {children}
      </div>
    </li>
  );
}

/** Who did it and when: the first line of every item. */
function Who({ name, ai, at, children }: { name: string; ai?: boolean; at?: string; children?: ReactNode }) {
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm">
      {ai ? <Bot className="size-4 text-muted-foreground" aria-hidden /> : <Person name={name} className="size-5" />}
      <strong data-testid="item-who">{name}</strong>{" "}
      {children && <span className="text-muted-foreground">{children}</span>}{" "}
      {at && (
        <time className="text-muted-foreground" dateTime={at} data-testid="item-when">
          · {when(at)}
        </time>
      )}
    </p>
  );
}

/** I-03: the proposal's opening, its prose up to the end of its first section, Read more right below it, Not promised at the end. */
function Opening({ p, at }: { p: Proposal; at?: string }) {
  const tx = useTx();
  const [open, setOpen] = useState(false);
  const prose = tx(p.prose);
  const { head, more } = firstSection(prose);
  return (
    <article className="rounded-xl border bg-card" data-testid="timeline-opening">
      <header className="border-b px-4 py-2">
        <Who name={p.submittedBy} at={at}>
          {t("opened this proposal")}
        </Who>
      </header>
      <div className="grid gap-3 px-4 py-3">
        <div className="type-body" data-testid="prose" data-expanded={open || !more}>
          <Markdown text={open || !more ? prose : head} />
        </div>
        {more && (
          <div>
            <Button variant="link" size="sm" className="h-auto px-0" onClick={() => setOpen((o) => !o)} aria-expanded={open} data-testid="read-more">
              {open ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />} {open ? t("Show less") : t("Read more")}
            </Button>
          </div>
        )}
        {p.notPromised.length > 0 && (
          <section className="grid gap-1 border-t pt-3" aria-labelledby="not-promised" data-testid="not-promised">
            <h3 id="not-promised" className="type-label uppercase tracking-wide">
              {t("Not promised")}
            </h3>
            <ul className="grid list-disc gap-1 pl-5 text-sm text-muted-foreground">
              {p.notPromised.map((n) => (
                <li key={n}>{tx(n)}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </article>
  );
}

const Pre = ({ text }: { text: string }) => <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-md bg-muted/60 p-2 font-mono text-[11px] leading-relaxed">{text}</pre>;

/** The intents of an extraction answer (only those with a quote: the answer's own). */
function answeredIntents(turn: HandoffTurn): (ExtractedIntent & { name: string })[] {
  const v = (turn.answer as { intents?: unknown } | undefined)?.intents;
  return Array.isArray(v) ? (v as (ExtractedIntent & { name: string; quote?: unknown })[]).filter((i) => typeof i?.slug === "string" && typeof i.quote === "string") : [];
}
function answeredProofs(turn: HandoffTurn): { intent: string; name: string }[] {
  const v = (turn.answer as { proofs?: unknown } | undefined)?.proofs;
  return Array.isArray(v) ? (v as { intent: string; name: string }[]).filter((x) => typeof x?.intent === "string") : [];
}

/** I-04: an AI step as a short event in plain words; its request and answer open only in a side panel. */
function AiEvent({ p, turn, previous }: { p: Proposal; turn: HandoffTurn; previous?: HandoffTurn }) {
  const [open, setOpen] = useState(false);
  const intents = answeredIntents(turn);
  const proofs = answeredProofs(turn);
  const delta = previous ? extractionDelta(answeredIntents(previous), intents) : undefined;
  let what: ReactNode;
  if (turn.answer === undefined) what = t("was asked to {step}; no answer yet", { step: stepTitle(turn.step).toLowerCase() });
  else if (turn.step === "extract") what = delta ? t("extracted the intents again: {added} new, {changed} changed, {same} unchanged", delta) : plural(intents.length, "extracted {n} intent", "extracted {n} intents");
  else if (turn.step === "derive") what = plural(proofs.length, "derived {n} proof", "derived {n} proofs");
  else what = t("answered {step}", { step: turn.step });
  return (
    <div className="grid gap-1.5" data-testid="ai-event" data-step={turn.step}>
      <Who name={t("The AI")} ai at={turn.at}>
        {what}
      </Who>
      {turn.step === "extract" && intents.length > 0 && (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm" aria-label={t("Intents extracted")}>
          {intents.map((i) => {
            const it = p.intents.find((x) => x.slug === i.slug);
            return (
              <li key={i.slug} data-testid="ai-intent">
                {it ? (
                  <a className="inline-flex items-center gap-1.5 hover:underline" href={href(featurePath(p, it.feature, it.id))}>
                    <IdPill id={shortId(it.id)} /> {i.name}
                  </a>
                ) : (
                  <span className="text-muted-foreground">{t("{name} (not in the proposal now)", { name: i.name })}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {turn.step === "derive" && proofs.length > 0 && (
        <a className="text-sm hover:underline" href={href(`proposals/${p.slug}/proofs`)}>
          {t("See the proofs")}
        </a>
      )}
      <div>
        <Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" onClick={() => setOpen(true)} data-testid="ai-open">
          <Braces aria-hidden /> {t("See request and answer")}
        </Button>
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full gap-3 overflow-y-auto sm:max-w-2xl" data-testid="ai-panel">
          <SheetHeader>
            <SheetTitle>{stepTitle(turn.step)}</SheetTitle>
            <SheetDescription className="font-mono text-xs">{turn.id}</SheetDescription>
          </SheetHeader>
          <div className="grid gap-2 px-4 pb-4">
            <p className="text-xs font-medium">{t("System")}</p>
            <Pre text={turn.system} />
            <p className="text-xs font-medium">{t("Request")}</p>
            <Pre text={turn.user} />
            <p className="text-xs font-medium">{t("The answer")}</p>
            {turn.answer === undefined ? <p className="text-sm text-muted-foreground">{t("No answer yet: an agent or a person writes the answer file next to the request.")}</p> : <Pre text={JSON.stringify(turn.answer, null, 2)} />}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** I-06: what one person did in the review, each intent a link. */
function ReviewActions({ p, a }: { p: Proposal; a: PersonActions }) {
  const links = (ids: string[]) => (
    <span className="inline-flex flex-wrap gap-1 align-middle">
      {ids.map((id) => {
        const it = p.intents.find((i) => i.id === id)!;
        return (
          <a key={id} href={href(featurePath(p, it.feature, it.id))} title={it.name}>
            <IdPill id={shortId(id)} />
          </a>
        );
      })}
    </span>
  );
  const rows: [keyof Omit<PersonActions, "name">, string, string][] = [
    ["approved", "approved {n} intent", "approved {n} intents"],
    ["amended", "amended {n} intent", "amended {n} intents"],
    ["rejected", "rejected {n} intent", "rejected {n} intents"],
    ["requested", "requested changes on {n} intent", "requested changes on {n} intents"],
  ];
  return (
    <div className="grid gap-1.5 rounded-xl border bg-card px-4 py-3" data-testid="review-actions" data-person={a.name}>
      <Who name={a.name}>{t("reviewed")}</Who>
      <ul className="grid gap-1 text-sm">
        {rows
          .filter(([k]) => a[k].length > 0)
          .map(([k, one, many]) => (
            <li key={k} className="flex flex-wrap items-center gap-2" data-action={k}>
              <span>{plural(a[k].length, one, many)}</span>
              {links(a[k])}
            </li>
          ))}
      </ul>
    </div>
  );
}

/** I-05: a stage the proposal entered, as a dated milestone drawn with the stage list's own marker. */
function Milestone({ label, look, at, note }: { label: string; look: Parameters<typeof StageMarker>[0]["look"]; at?: string; note?: string }) {
  return (
    <p className="flex flex-wrap items-center gap-2 py-1 text-sm">
      <StageMarker look={look} testId="milestone-marker" className="size-4" />
      <strong>{label}</strong>
      {note && <span className="text-muted-foreground">{note}</span>}
      {at && (
        <time className="text-muted-foreground" dateTime={at} data-testid="item-when">
          · {when(at)}
        </time>
      )}
    </p>
  );
}

/** When the proposal last entered a stage: its stage log, else its runs (testing, done). */
function enteredAt(stage: string, log: { stage: string; at: string }[], runs: ProofRunRecord[]): string | undefined {
  const own = [...log].reverse().find((r) => r.stage === stage);
  if (own) return own.at;
  if (stage === "testing") return runs[0]?.at;
  if (stage === "done") return runs.find((r) => r.ok)?.at;
  return undefined;
}

/** The sidebar's Kinds and Features sections (I-09). */
function KindsSection({ p }: { p: Proposal }) {
  const kinds = [...new Set(p.intents.flatMap((i) => i.kinds ?? []))] as IntentKind[];
  return (
    <section className="grid gap-2" data-testid="sidebar-section" data-section="kinds" aria-labelledby="sidebar-kinds">
      <h2 id="sidebar-kinds" className="type-label uppercase tracking-wide">
        {t("Kinds")}
      </h2>
      {kinds.length ? <KindChips kinds={kinds} /> : <p className="text-sm text-muted-foreground">{t("No intent has a kind.")}</p>}
    </section>
  );
}
function FeaturesSection({ p }: { p: Proposal }) {
  const tx = useTx();
  return (
    <section className="grid gap-2" data-testid="sidebar-section" data-section="features" aria-labelledby="sidebar-features">
      <h2 id="sidebar-features" className="type-label uppercase tracking-wide">
        {t("Features")}
      </h2>
      <ul className="grid gap-1.5 text-sm">
        {p.features.map((f) => (
          <li key={f.feature} className="flex min-w-0 items-center gap-2">
            <ChangeBadge change={f.change} compact />
            <a className="min-w-0 flex-1 truncate hover:underline" href={href(featurePath(p, f.feature))} title={tx(f.name)}>
              {tx(f.name)}
            </a>
            <span className="text-xs tabular-nums text-muted-foreground">{plural(f.intents.length, "{n} intent", "{n} intents")}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Conversation({ p }: { p: Proposal }) {
  const { data } = useWorkspace();
  const turns = data?.transcripts?.[p.slug] ?? [];
  const runs = data?.runs?.[p.slug] ?? [];
  const log = data?.stages?.[p.slug] ?? [];
  const set = data?.demonstrations?.[p.slug];
  const stages = stagesOf(p, log, runs);
  const people = useMemo(() => reviewActions(p), [p]);
  const extracts = turns.filter((x) => x.step === "extract");
  const derives = turns.filter((x) => x.step !== "extract");
  const reached = (id: string) => stages.steps.find((s) => s.id === id && s.state !== "todo");
  const milestone = (id: string) => {
    const i = stages.steps.findIndex((s) => s.id === id);
    const s = stages.steps[i];
    if (!s || s.state === "todo") return null;
    return (
      <Item key={`stage-${id}`} kind="stage" icon={<GitCommitVertical />}>
        <div data-testid="stage-milestone" data-stage={id}>
          <Milestone label={s.label} look={stepLook(stages.steps, i, stages.stage.closed)} at={enteredAt(id, log, runs)} note={s.detail} />
        </div>
      </Item>
    );
  };
  const built = set?.demonstrations.filter((d) => d.status === "built").length ?? 0;
  const missing = (set?.demonstrations.length ?? 0) - built;
  const backTo = [...log].reverse().find((r) => r.back);

  return (
    <div className="mx-auto grid w-full max-w-[80rem] gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start" data-testid="conversation">
      <ol className="relative grid min-w-0 gap-4" aria-label={t("Timeline")} data-testid="timeline">
        <span aria-hidden className="absolute bottom-0 left-4 top-0 w-0.5 -translate-x-1/2 bg-border" data-testid="timeline-line" />
        {milestone("proposed")}
        <Item kind="opening" icon={<Sparkles />}>
          <Opening p={p} at={enteredAt("proposed", log, runs)} />
        </Item>
        {extracts.map((turn, k) => (
          <Item key={turn.id} kind="ai" icon={<Bot />}>
            <AiEvent p={p} turn={turn} previous={k > 0 ? extracts[k - 1] : undefined} />
          </Item>
        ))}
        {!turns.length && (
          <Item kind="ai" icon={<Bot />}>
            <p className="text-sm text-muted-foreground" data-testid="transcript-absent">
              {t("No AI transcript here: the requests and answers of the proposal's AI steps stay in .lastro/llm/ on the machine that ran it, and are never committed.")}
            </p>
          </Item>
        )}
        {set && set.demonstrations.length > 0 && (
          <Item kind="demonstrations" icon={<Play />}>
            <div className="grid gap-1" data-testid="demonstrations-event">
              <Who name={t("The agent")} ai>
                {plural(built, "built {n} demonstration", "built {n} demonstrations")}
                {missing > 0 && <> · {t("{n} could not be built", { n: missing })}</>}
              </Who>
              <a className="text-sm hover:underline" href={href(`proposals/${p.slug}/features`)}>
                {t("See them in Changes")}
              </a>
            </div>
          </Item>
        )}
        {milestone("in-review")}
        {reached("in-review") &&
          people.map((a) => (
            <Item key={`review-${a.name}`} kind="review" icon={<ListChecks />}>
              <ReviewActions p={p} a={a} />
            </Item>
          ))}
        {p.decisions.map((d) => (
          <Item key={d.id} kind="decision" icon={<ShieldCheck />}>
            <DecisionLine p={p} d={d} />
          </Item>
        ))}
        {p.threads.map((x) => (
          <Item key={x.id} kind="comment" icon={<MessageSquarePlus />}>
            <CommentCard p={p} t={x} />
          </Item>
        ))}
        {milestone("implementing")}
        {derives.map((turn) => (
          <Item key={turn.id} kind="ai" icon={<Bot />}>
            <AiEvent p={p} turn={turn} />
          </Item>
        ))}
        {milestone("testing")}
        {runs.map((r) => {
          const own = r.outcomes.filter((o) => o.role !== "superseded");
          const passed = own.filter((o) => o.passed).length;
          return (
            <Item key={`run-${r.run}`} kind="run" icon={<FlaskConical />}>
              <a className="grid gap-0.5 rounded-xl border bg-card px-4 py-2 hover:bg-muted/40" href={href(`proposals/${p.slug}/runs`)} data-testid="run-event" data-run={r.run} data-ok={r.ok}>
                <Who name="Lastro" ai at={r.at}>
                  {t("ran the proofs (run {n}): {passed} of {total} passed", { n: r.run, passed, total: own.length })}
                </Who>
              </a>
            </Item>
          );
        })}
        {stages.back && backTo && (
          <Item kind="stage" icon={<GitCommitVertical />}>
            <div data-testid="stage-milestone" data-stage="back">
              <Milestone label={t("Sent back to {stage}", { stage: stages.steps.find((s) => s.id === stages.back!.to)?.label ?? stages.back.to })} look="running" at={backTo.at} note={t("intents need review again")} />
            </div>
          </Item>
        )}
        {milestone("done")}
        {stages.stage.closed && (
          <Item kind="stage" icon={<GitCommitVertical />}>
            <div data-testid="stage-milestone" data-stage="closed">
              <Milestone label={t("Closed")} look="stopped" at={[...log].reverse().find((r) => r.closed)?.at} />
            </div>
          </Item>
        )}
        <Item kind="comment-box" icon={<MessageSquarePlus />}>
          <div className="rounded-xl border bg-card px-4 py-3" data-testid="comment-box">
            <CommentBox p={p} />
          </div>
        </Item>
      </ol>
      <ProposalAside p={p} className="order-first lg:sticky lg:top-[4.5rem] lg:order-none lg:max-h-[calc(100vh-5.5rem)] lg:overflow-y-auto" />
    </div>
  );
}

/** The column with the reviewers, the stage, the kinds, the features and the implementation, beside a tab's content. */
export function ProposalAside({ p, className }: { p: Proposal; className?: string }) {
  const { data } = useWorkspace();
  const stages = stagesOf(p, data?.stages?.[p.slug] ?? [], data?.runs?.[p.slug] ?? []);
  return (
    <aside className={cn("grid gap-4 rounded-xl border bg-card p-4", className)} aria-label={t("About this proposal")} data-testid="conversation-sidebar">
      <ReviewBox p={p} stages={stages} onSelect={(s) => (location.hash = href(stageTarget(p, s)))} />
      <Separator data-testid="sidebar-divider" />
      <KindsSection p={p} />
      <Separator data-testid="sidebar-divider" />
      <FeaturesSection p={p} />
      <Separator data-testid="sidebar-divider" />
      <div data-testid="sidebar-section" data-section="implementation">
        <PullRequests p={p} />
      </div>
    </aside>
  );
}
