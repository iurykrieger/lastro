// The Summary tab (P-summary-instead-of-receipt): the problem the proposal solves with its status in the corner, the
// intents with the proofs that hold each one, and every intent's demonstrations. The rules are the SDK's
// (summarizeProposal), the same the pull request's text follows.
import { useState, type ReactNode } from "react";
import { ArrowLeftRight, Braces, ChevronRight, Circle, CircleCheck, CircleDashed, CircleX, Clock3, Film, Image, Pencil, Route, Table2, Terminal, Webhook, Workflow, type LucideIcon } from "lucide-react";
import { SUMMARY_TEXTS, summarizeProposal, type Demonstration, type DemonstrationKind, type Proposal, type SummaryMark, type SummaryProof, type SummaryStatus } from "@lastro/sdk";
import { Badge, type BadgeProps } from "@lastro/ui/components/ui/badge";
import { Button } from "@lastro/ui/components/ui/button";
import { Carousel } from "@lastro/ui/components/demo/carousel";
import { Textarea } from "@lastro/ui/components/ui/textarea";
import { Built, served, useDemonstrations } from "@/components/Demonstrations";
import { proofPath } from "@/components/ProofsTab";
import { shortId } from "@/lib/review";
import { href } from "@/lib/router";
import { useTx } from "@/lib/translation";
import { cn } from "@/lib/utils";
import { WithAside } from "@/components/ProposalAside";
import { useWorkspace } from "@/lib/workspace";
import { t, words } from "@/lib/i18n";

const MARK: Record<SummaryMark, { icon: LucideIcon; tone: string; label: string }> = {
  proved: { icon: CircleCheck, tone: "text-proved", label: "Proved" },
  sampled: { icon: CircleDashed, tone: "text-evidence", label: "Passed on examples only" },
  beyond: { icon: Circle, tone: "text-muted-foreground", label: "Cannot be proved" },
  failed: { icon: CircleX, tone: "text-fail", label: "Failed" },
  "not-run": { icon: Clock3, tone: "text-muted-foreground", label: "Not run" },
};

const STATUS: Record<SummaryStatus, { icon: LucideIcon; variant: BadgeProps["variant"] }> = {
  proved: { icon: CircleCheck, variant: "proved" },
  partial: { icon: CircleDashed, variant: "evidence" },
  failed: { icon: CircleX, variant: "fail" },
  unproved: { icon: Clock3, variant: "outline" },
};

function Mark({ mark }: { mark: SummaryMark }) {
  const { icon: Icon, tone, label } = MARK[mark];
  return <Icon className={cn("mt-0.5 size-4 shrink-0", tone)} role="img" aria-label={t(label)} />;
}

const SECTION = "grid min-w-0 gap-4 p-4 sm:p-6";
const SECTION_TITLE = "flex items-center gap-1 text-sm font-semibold text-muted-foreground";

function Section({ title, corner, testId, children }: { title: ReactNode; corner?: ReactNode; testId?: string; children: ReactNode }) {
  return (
    <section className={SECTION} data-testid={testId}>
      <div className="flex min-h-7 items-center justify-between gap-3">
        <h2 className={SECTION_TITLE}>{title}</h2>
        {corner}
      </div>
      {children}
    </section>
  );
}

/** One proof, linking to its details; what broke it, or why it did not run, on the line below. */
function ProofLine({ x, to }: { x: SummaryProof; to: string }) {
  const tx = useTx();
  return (
    <li data-testid="summary-proof" data-proof={x.id} data-mark={x.mark}>
      <a href={href(to)} className="group -mx-2 flex items-start gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground">
        <Mark mark={x.mark} />
        <span className="grid min-w-0 gap-0.5">
          <span className="underline decoration-border underline-offset-4 group-hover:decoration-current">{tx(x.name)}</span>
          {x.counterexample && (
            <code className="break-all font-mono text-xs">
              {JSON.stringify(x.counterexample.input)} → {JSON.stringify(x.counterexample.output)}
            </code>
          )}
          {x.waivedBy && (
            <span className="text-xs">
              {t("Waived by")} {x.waivedBy}
            </span>
          )}
          {x.reason && <span className="break-words text-xs">{x.reason}</span>}
        </span>
        <ChevronRight className="mt-0.5 size-4 shrink-0" aria-hidden />
      </a>
    </li>
  );
}

/** The problem, and the pencil that corrects it: no approval is lost. */
function Problem({ p, text, corner }: { p: Proposal; text: string; corner: ReactNode }) {
  const tx = useTx();
  const { act, busy, reviewer } = useWorkspace();
  const [draft, setDraft] = useState<string>();
  return (
    <Section
      testId="summary-problem"
      corner={corner}
      title={
        <>
          {t("Problem")}
          {reviewer && draft === undefined && (
            <Button variant="ghost" size="icon" className="size-7 text-muted-foreground" aria-label={t("Correct the problem")} onClick={() => setDraft(text)}>
              <Pencil className="size-3.5" aria-hidden />
            </Button>
          )}
        </>
      }
    >
      {draft === undefined ? (
        <p className="break-words text-lg leading-relaxed">{tx(text)}</p>
      ) : (
        <form
          className="grid gap-3"
          onSubmit={async (ev) => {
            ev.preventDefault();
            if (await act(p.id, { type: "problem", text: draft })) setDraft(undefined);
          }}
        >
          <Textarea aria-label={t("Problem")} rows={3} autoFocus value={draft} onChange={(ev) => setDraft(ev.target.value)} className="text-base leading-relaxed" />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(undefined)}>
              {t("Cancel")}
            </Button>
            <Button type="submit" size="sm" disabled={busy || !draft.trim()}>
              {t("Save")}
            </Button>
          </div>
        </form>
      )}
    </Section>
  );
}

/** What a demonstration without a picture shows in its thumbnail. */
const KIND_ICON: Record<DemonstrationKind, LucideIcon> = {
  screenshot: Image,
  recording: Film,
  flowchart: Workflow,
  sequence: ArrowLeftRight,
  statechart: Route,
  data: Braces,
  examples: Table2,
  terminal: Terminal,
  api: Webhook,
};

/** A demonstration's picture, the after first; without one, its kind's icon and its title. */
function Thumbnail({ d }: { d: Demonstration }) {
  const tx = useTx();
  const picture = [...d.after, ...d.before].find((f) => /\.(png|jpe?g|gif|webp|svg)$/i.test(f));
  if (picture) return <img src={served(picture)} alt="" draggable={false} className="size-full object-cover object-top" />;
  const Icon = KIND_ICON[d.kind];
  return (
    <span className="grid gap-1.5 p-2">
      <Icon className="size-4" aria-hidden />
      <span className="line-clamp-2 break-words leading-snug">{tx(d.title)}</span>
    </span>
  );
}

/** Every intent's demonstrations, one at a time: a feature's global one first, then in the intents' order. */
function Demonstrations({ demos }: { demos: Demonstration[] }) {
  const tx = useTx();
  const [n, setN] = useState(0);
  const at = Math.min(n, demos.length - 1);
  const cur = demos[at]!;
  return (
    <section className={SECTION} data-testid="summary-demonstrations">
      <Carousel
        heading={<h2 className={SECTION_TITLE}>{t("Demonstrations")}</h2>}
        label={t("Demonstrations")}
        items={demos.map((d) => ({ title: tx(d.title), thumbnail: <Thumbnail d={d} /> }))}
        index={at}
        onIndex={setN}
        words={words}
      >
        <Built key={at} d={cur} heading={tx(cur.title)} />
      </Carousel>
    </section>
  );
}

export function Summary({ p }: { p: Proposal }) {
  const { data } = useWorkspace();
  const tx = useTx();
  const { set } = useDemonstrations(p);
  const s = summarizeProposal(p, data?.features ?? []);
  const texts = SUMMARY_TEXTS[data?.language?.texts ?? "en-US"];
  const order = new Map(s.intents.map((i, k) => [i.id, k]));
  const demos = (set?.demonstrations ?? [])
    .filter((d) => d.status === "built" && (!d.intent || order.has(d.intent)))
    .sort((a, b) => (a.intent ? order.get(a.intent)! : -1) - (b.intent ? order.get(b.intent)! : -1));
  const { icon: Icon, variant } = STATUS[s.status];
  const status = (
    <Badge variant={variant} className="shrink-0 gap-1 text-sm" data-testid="summary-status" data-status={s.status}>
      {/* The text's own mark is an emoji; here it is the kit's icon. */}
      <Icon className="size-4" aria-hidden /> {texts.status[s.status].replace(/^\S+ /, "")}
    </Badge>
  );
  const feature = (proof: string) => p.lastRun?.outcomes.find((o) => o.proof === proof)?.feature;
  return (
    <WithAside p={p}>
    <div className="w-full min-w-0 divide-y rounded-xl border bg-card" data-testid="summary">
      {s.problem && <Problem key={s.problem} p={p} text={s.problem} corner={status} />}
      <Section title={s.ran ? texts.changed : texts.changes} corner={s.problem ? undefined : status}>
        <ol className="grid gap-5">
          {s.intents.map((i) => (
            <li key={i.id} className="grid min-w-0 gap-1.5" data-testid="summary-intent" data-intent={i.id}>
              <a className="break-words text-lg font-semibold leading-snug underline-offset-4 hover:underline" href={href(`proposals/${p.id}/features/${shortId(i.id)}`)}>
                {tx(i.name)}
              </a>
              {i.beyond && (
                <p className="flex items-start gap-2 text-sm text-muted-foreground" data-testid="summary-beyond">
                  <Mark mark="beyond" />
                  <span>
                    {[texts.beyond[i.beyond.reason], ...(i.beyond.signedBy.length ? [texts.signedOff.replace("{who}", () => i.beyond!.signedBy.join(", "))] : [])].join("; ")}
                  </span>
                </p>
              )}
              {i.shown.length > 0 && (
                <ul className="grid">
                  {i.shown.map((x) => (
                    <ProofLine key={x.id} x={x} to={proofPath(p, i.id, x.id)} />
                  ))}
                </ul>
              )}
              {i.more > 0 && (
                <a className="text-sm text-muted-foreground hover:underline" href={href(proofPath(p, i.id))} data-testid="summary-more">
                  {texts.more.replace("{n}", String(i.more))}
                </a>
              )}
            </li>
          ))}
          {s.regressions.length > 0 && (
            <li className="grid min-w-0 gap-1.5" data-testid="summary-regressions">
              <span className="text-lg font-semibold leading-snug">{texts.others}</span>
              <ul className="grid">
                {s.regressions.map((x) => (
                  <ProofLine key={x.id} x={x} to={x.mark === "not-run" ? proofPath(p) : `features/${feature(x.id) ?? ""}`} />
                ))}
              </ul>
            </li>
          )}
        </ol>
        {s.enginesDisagree && (
          <p className="flex items-start gap-2 text-sm text-fail">
            <Mark mark="failed" /> {texts.enginesDisagree}
          </p>
        )}
      </Section>
      {demos.length > 0 && <Demonstrations demos={demos} />}
    </div>
    </WithAside>
  );
}
